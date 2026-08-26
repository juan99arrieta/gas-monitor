/*
 * Monitor de gases - firmware para ESP8266 / ESP32, 3 sensores, 1 LED
 * ---------------------------------------------------
 * Lee 3 sensores de gas MQ-x y envía cada lectura al dashboard en Vercel
 * vía HTTP POST en formato JSON, una petición por sensor.
 *
 * Funciona tanto en placas ESP8266 (NodeMCU, Wemos D1, etc.) como en
 * ESP32 - el código detecta la placa automáticamente.
 *
 * IMPORTANTE (solo si usas ESP8266/NodeMCU/Wemos D1 mini o D1 R2): esa
 * placa solo tiene UN pin analógico (A0). Por eso aquí el sensor 1 es el
 * único que se lee en A0, y los sensores 2 y 3 se leen por su salida
 * DIGITAL (pin "DO" del módulo), que ya trae un comparador LM393
 * integrado: el propio módulo decide "gas / no gas" comparando contra un
 * umbral que ajustas girando el potenciómetro que trae la placa del
 * sensor, y entrega ese resultado como HIGH/LOW. Eso significa que los
 * sensores 2 y 3 NO dan un valor graduado: solo pueden reportar 0 (seguro)
 * o 100 (activado). Si usas ESP32, tiene varios pines ADC libres y puedes
 * cambiar los sensores 2 y 3 a modo analógico (ver comentarios en
 * readAllSensors()).
 *
 * Solo D5, D6 y D7 están conectados aquí porque son los únicos 3 pines
 * digitales confirmados sanos en esta placa (el resto se dañaron
 * probablemente por probarlos con 5V en vez de 3.3V). Si tienes más pines
 * sanos disponibles, puedes moverlos, pero con estos 3 alcanza justo para
 * 2 sensores digitales + el LED de estado.
 *
 * ---- LED único de estado (D7) ----------------------------------------
 *   Apagado:      el último envío al servidor falló (o no hay WiFi).
 *   Encendido fijo: enviando correctamente Y ninguna lectura en peligro.
 *   Parpadeando (cada 0.5s): enviando correctamente Y alguna lectura está
 *                 en zona de peligro.
 *   Si mientras parpadea el envío empieza a fallar, se apaga de
 *   inmediato. Si la lectura vuelve a zona segura, el LED se apaga 1
 *   segundo (para que notes el cambio) y luego queda encendido fijo.
 *
 * CONFIGURA ESTOS VALORES ANTES DE SUBIR EL SKETCH:
 *   - WIFI_SSID / WIFI_PASSWORD
 *   - SERVER_HOST (tu dominio de Vercel, sin "https://" ni "/")
 *   - API_KEY (debe ser IGUAL a INGEST_API_KEY en las variables de entorno
 *     de Vercel)
 *   - Ajusta el potenciómetro de los sensores 2 y 3 en aire limpio hasta
 *     que su LED de a bordo esté apagado, y confirma con DO_ACTIVE_LOW_2/3
 *     si tu módulo reporta "gas detectado" con DO en LOW o en HIGH (revisa
 *     el LED del módulo mientras acercas gas/encendedor sin llama).
 *
 * Requiere las siguientes librerías (Arduino Library Manager):
 *   - ArduinoJson (by Benoit Blanchon)
 *   - Para ESP8266: librerías ESP8266WiFi / ESP8266HTTPClient (incluidas
 *     al instalar el core "ESP8266 Boards" en el gestor de placas)
 *   - Para ESP32: librerías WiFi / HTTPClient (incluidas al instalar el
 *     core "ESP32 Boards")
 */

#include <ArduinoJson.h>

#if defined(ESP32)
  #include <WiFi.h>
  #include <HTTPClient.h>
#elif defined(ESP8266)
  #include <ESP8266WiFi.h>
  #include <ESP8266HTTPClient.h>
  #include <WiFiClientSecure.h>
#else
  #error "Este sketch está escrito para placas ESP8266 o ESP32."
#endif

// ---------------------- CONFIGURACIÓN ----------------------------------

const char *WIFI_SSID = "Juanito";
const char *WIFI_PASSWORD = "12345678";

// Dominio de tu proyecto en Vercel, SIN "https://" y SIN "/" al final.
// Ejemplo: "gas-dashboard.vercel.app"
const char *SERVER_HOST = "gas-monitor-five.vercel.app";

// Debe coincidir exactamente con INGEST_API_KEY configurada en Vercel.
const char *API_KEY = "change-me-to-a-long-random-string";

const char *DEVICE_ID = "arduino-01";

// Nombres de cada sensor (aparecen tal cual en el dashboard). Cámbialos si
// usas otros modelos (ej. MQ-7 para CO, MQ-135 para calidad de aire).
const char *SENSOR_TYPE_1 = "MQ-2";
const char *SENSOR_TYPE_2 = "MQ-7";
const char *SENSOR_TYPE_3 = "MQ-135";

const int GAS_SENSOR_1_PIN = A0; // único pin analógico (AO del sensor 1)
#if defined(ESP32)
  const int GAS_SENSOR_2_PIN = 32; // DO del sensor 2 (o AO si migras a ESP32)
  const int GAS_SENSOR_3_PIN = 33; // DO del sensor 3 (o AO si migras a ESP32)
  const int LED_PIN = 25;          // único LED de estado
#else
  const int GAS_SENSOR_2_PIN = D5; // DO del sensor 2 (único pin confirmado sano)
  const int GAS_SENSOR_3_PIN = D6; // DO del sensor 3 (único pin confirmado sano)
  const int LED_PIN = D7;          // único LED de estado (el tercer pin sano)
#endif

// La mayoría de módulos MQ con LM393 ponen DO en LOW cuando detectan gas
// por encima del umbral del potenciómetro (alarma "activa en bajo"). Si el
// LED de tu módulo se enciende y esto no marca peligro (o al revés), pon el
// valor contrario aquí.
const bool DO_ACTIVE_LOW_2 = true;
const bool DO_ACTIVE_LOW_3 = true;

const unsigned long SEND_INTERVAL_MS = 5000; // enviar una lectura cada 5 s

// Debe coincidir con GAS_DANGER_THRESHOLD_PPM en Vercel (rawToPPM() entrega
// un valor normalizado de 0 a 100, no ppm real). Los sensores 2 y 3 solo
// pueden valer 0 o 100 (ver nota arriba), así que cualquier umbral menor a
// 100 los deja "en peligro" en cuanto su DO se activa.
const float DANGER_THRESHOLD_PPM = 60.0;

const unsigned long LED_BLINK_INTERVAL_MS = 500; // parpadeo en peligro: cada 0.5s
const unsigned long LED_SAFE_DELAY_MS = 1000;    // pausa apagado al salir de peligro

// ------------------------------------------------------------------------

unsigned long lastSend = 0;

// Los 3 sensores se envían como 3 peticiones POST separadas, pero deben
// poder reagruparse en el dashboard como "una sola muestra". Este contador
// se incrementa una vez por ciclo de envío y viaja en las 3 peticiones.
unsigned long readingCycle = 0;

// Estado que controla el LED único (ver diagrama de estados en la cabecera).
bool lastSendOk = false;
bool dangerActive = false;
unsigned long ledSafeAt = 0;      // hasta este millis() el LED debe seguir apagado tras salir de peligro
unsigned long lastBlinkToggle = 0;
bool blinkOn = false;

struct SensorReadings {
  float ppm1, ppm2, ppm3;
  int raw1, raw2, raw3;
};

void setup() {
  Serial.begin(115200);
  delay(200);

  pinMode(GAS_SENSOR_1_PIN, INPUT);
  pinMode(GAS_SENSOR_2_PIN, INPUT);
  pinMode(GAS_SENSOR_3_PIN, INPUT);
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW); // apagado hasta el primer envío exitoso

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Conectando a WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();
  Serial.print("Conectado. IP: ");
  Serial.println(WiFi.localIP());
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi desconectado, reintentando...");
    lastSendOk = false;
    updateStatusLed();
    WiFi.reconnect();
    delay(2000);
    return;
  }

  updateStatusLed();

  unsigned long now = millis();
  if (now - lastSend >= SEND_INTERVAL_MS) {
    lastSend = now;

    SensorReadings r = readAllSensors();
    printReadings(readingCycle, r);

    bool ok1 = sendReading(SENSOR_TYPE_1, r.ppm1, r.raw1, readingCycle, false);
    bool ok2 = sendReading(SENSOR_TYPE_2, r.ppm2, r.raw2, readingCycle, true);
    bool ok3 = sendReading(SENSOR_TYPE_3, r.ppm3, r.raw3, readingCycle, true);
    lastSendOk = ok1 && ok2 && ok3;

    bool newDanger = r.ppm1 >= DANGER_THRESHOLD_PPM ||
                     r.ppm2 >= DANGER_THRESHOLD_PPM ||
                     r.ppm3 >= DANGER_THRESHOLD_PPM;
    if (dangerActive && !newDanger) {
      // Acaba de salir de peligro: apaga el LED 1s antes de dejarlo fijo.
      ledSafeAt = millis() + LED_SAFE_DELAY_MS;
    }
    dangerActive = newDanger;

    readingCycle++;
  }
}

// Actualiza el LED único según lastSendOk / dangerActive. Se llama en cada
// vuelta de loop() (no solo cuando se envía) para que el parpadeo y la
// pausa de 1s se vean fluidos, no solo cada SEND_INTERVAL_MS.
void updateStatusLed() {
  unsigned long now = millis();

  if (!lastSendOk) {
    digitalWrite(LED_PIN, LOW);
    return;
  }

  if (dangerActive) {
    if (now - lastBlinkToggle >= LED_BLINK_INTERVAL_MS) {
      lastBlinkToggle = now;
      blinkOn = !blinkOn;
      digitalWrite(LED_PIN, blinkOn ? HIGH : LOW);
    }
    return;
  }

  // Enviando bien y en zona segura.
  if ((long)(now - ledSafeAt) < 0) {
    digitalWrite(LED_PIN, LOW); // pausa de 1s tras salir de peligro
    return;
  }
  digitalWrite(LED_PIN, HIGH);
}

// Imprime las 3 lecturas del ciclo juntas y en formato legible, antes de
// mandarlas (los 3 POST se ven abajo, uno por línea, más compactos).
void printReadings(unsigned long cycle, const SensorReadings &r) {
  Serial.println();
  Serial.printf("=== Ciclo %lu ===\n", cycle);
  printOneReading(SENSOR_TYPE_1, r.ppm1, r.raw1);
  printOneReading(SENSOR_TYPE_2, r.ppm2, r.raw2);
  printOneReading(SENSOR_TYPE_3, r.ppm3, r.raw3);
}

void printOneReading(const char *sensorType, float ppm, int raw) {
  bool dangerous = ppm >= DANGER_THRESHOLD_PPM;
  Serial.printf(
      "  %-8s %6.1f / 100  (raw=%-4d) %s\n",
      sensorType,
      ppm,
      raw,
      dangerous ? "*** PELIGRO ***" : "seguro"
  );
}

SensorReadings readAllSensors() {
  SensorReadings r;

  r.raw1 = analogRead(GAS_SENSOR_1_PIN);
  r.ppm1 = rawToPPM(r.raw1);

  // Sensores 2 y 3: leídos por su salida digital (DO), así que solo pueden
  // valer 0 (seguro) o 100 (activado) - ver nota de cabecera del archivo.
  // Si migras a ESP32 y conectas su AO a un pin ADC, reemplaza estas 2
  // líneas por analogRead()+rawToPPM() igual que el sensor 1.
  int do2 = digitalRead(GAS_SENSOR_2_PIN);
  int do3 = digitalRead(GAS_SENSOR_3_PIN);
  bool triggered2 = DO_ACTIVE_LOW_2 ? (do2 == LOW) : (do2 == HIGH);
  bool triggered3 = DO_ACTIVE_LOW_3 ? (do3 == LOW) : (do3 == HIGH);
  r.raw2 = do2;
  r.raw3 = do3;
  r.ppm2 = triggered2 ? 100.0 : 0.0;
  r.ppm3 = triggered3 ? 100.0 : 0.0;

  return r;
}

// -------------------------------------------------------------------------
// IMPORTANTE: esta es una conversión de ejemplo, NO una calibración real.
// Cada sensor de gas (MQ-2, MQ-135, MQ-7, ...) tiene su propia curva
// Rs/Ro que depende del datasheet del fabricante y de una calibración en
// aire limpio. Sustituye esta función por la fórmula específica de tu
// sensor si necesitas valores de ppm precisos. Mientras tanto, esto
// entrega un valor proporcional a la lectura analógica (0-100 en un ESP32
// con ADC de 12 bits, 0-100 en un ESP8266 con ADC de 10 bits) que sirve
// para probar el flujo completo end-to-end. Solo aplica al sensor 1
// (único conectado en modo analógico en ESP8266).
// -------------------------------------------------------------------------
float rawToPPM(int raw) {
  #if defined(ESP32)
    const float ADC_MAX = 4095.0; // ADC de 12 bits
  #else
    const float ADC_MAX = 1023.0; // ADC de 10 bits (ESP8266)
  #endif
  return (raw / ADC_MAX) * 100.0;
}

bool sendReading(const char *sensorType, float ppm, int raw, unsigned long cycle, bool isDigital) {
  JsonDocument doc;
  doc["gas_ppm"] = ppm;
  doc["raw_value"] = raw;
  doc["sensor_type"] = sensorType;
  doc["device_id"] = DEVICE_ID;
  doc["reading_cycle"] = cycle;
  doc["is_digital"] = isDigital;

  String payload;
  serializeJson(doc, payload);

  String url = String("https://") + SERVER_HOST + "/api/readings";

  HTTPClient http;

#if defined(ESP8266)
  WiFiClientSecure client;
  client.setInsecure(); // el ESP8266 no valida el certificado TLS de Vercel
  http.begin(client, url);
#else
  http.begin(url); // en ESP32, HTTPClient maneja HTTPS automáticamente
#endif

  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-api-key", API_KEY);

  int statusCode = http.POST(payload);
  bool ok = statusCode == 201;

  if (ok) {
    Serial.printf("  -> %-8s enviado OK (201)\n", sensorType);
  } else if (statusCode > 0) {
    Serial.printf("  -> %-8s respuesta inesperada: %d %s\n", sensorType, statusCode, http.getString().c_str());
  } else {
    Serial.printf("  -> %-8s ERROR: %s\n", sensorType, http.errorToString(statusCode).c_str());
  }

  http.end();
  return ok;
}
