/*
 * Monitor de gases - firmware para ESP8266 / ESP32
 * ---------------------------------------------------
 * Lee un sensor de gas analógico (ej. MQ-2, MQ-135) y envía cada lectura
 * al dashboard en Vercel vía HTTP POST en formato JSON.
 *
 * Funciona tanto en placas ESP8266 (NodeMCU, Wemos D1, etc.) como en
 * ESP32 - el código detecta la placa automáticamente.
 *
 * CONFIGURA ESTOS VALORES ANTES DE SUBIR EL SKETCH:
 *   - WIFI_SSID / WIFI_PASSWORD
 *   - SERVER_HOST (tu dominio de Vercel, sin "https://" ni "/")
 *   - API_KEY (debe ser IGUAL a INGEST_API_KEY en las variables de entorno
 *     de Vercel)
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

const char *WIFI_SSID = "TU_WIFI";
const char *WIFI_PASSWORD = "TU_CONTRASENA";

// Dominio de tu proyecto en Vercel, SIN "https://" y SIN "/" al final.
// Ejemplo: "gas-dashboard.vercel.app"
const char *SERVER_HOST = "tu-proyecto.vercel.app";

// Debe coincidir exactamente con INGEST_API_KEY configurada en Vercel.
const char *API_KEY = "change-me-to-a-long-random-string";

const char *DEVICE_ID = "arduino-01";
const char *SENSOR_TYPE = "MQ-2";

const int GAS_SENSOR_PIN = A0;   // pin analógico donde está conectado el sensor
const unsigned long SEND_INTERVAL_MS = 10000; // enviar una lectura cada 10 s

// Debe coincidir con GAS_DANGER_THRESHOLD_PPM en Vercel (rawToPPM() entrega
// un valor normalizado de 0 a 100, no ppm real) para que el LED rojo/verde
// local sea consistente con lo que decide el servidor.
const float DANGER_THRESHOLD_PPM = 60.0;

// ---- LEDs de estado ------------------------------------------------------
// Blanco: parpadea cada segundo mientras el firmware está vivo y leyendo.
// Verde:  encendido cuando la última lectura está en zona segura.
// Rojo:   encendido cuando la última lectura está en zona de riesgo.
#if defined(ESP32)
  const int LED_HEARTBEAT_PIN = 25;
  const int LED_SAFE_PIN = 26;
  const int LED_DANGER_PIN = 27;
#else
  const int LED_HEARTBEAT_PIN = D1;
  const int LED_SAFE_PIN = D2;
  const int LED_DANGER_PIN = D5;
#endif

const unsigned long HEARTBEAT_INTERVAL_MS = 500; // toggle cada 500ms = parpadeo cada 1s
const unsigned long LOCAL_READ_INTERVAL_MS = 200; // refresco de LEDs verde/rojo

// ------------------------------------------------------------------------

unsigned long lastSend = 0;
unsigned long lastHeartbeatToggle = 0;
unsigned long lastLocalRead = 0;
bool heartbeatOn = false;

void setup() {
  Serial.begin(115200);
  delay(200);

  pinMode(GAS_SENSOR_PIN, INPUT);
  pinMode(LED_HEARTBEAT_PIN, OUTPUT);
  pinMode(LED_SAFE_PIN, OUTPUT);
  pinMode(LED_DANGER_PIN, OUTPUT);

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Conectando a WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
    // Parpadea el LED blanco también mientras intenta conectar, para que
    // "encendido fijo" nunca sea un estado válido: si algo va mal (WiFi
    // no conecta) el heartbeat lo delata en vez de quedarse pegado.
    heartbeatOn = !heartbeatOn;
    digitalWrite(LED_HEARTBEAT_PIN, heartbeatOn ? HIGH : LOW);
  }
  digitalWrite(LED_HEARTBEAT_PIN, LOW);
  Serial.println();
  Serial.print("Conectado. IP: ");
  Serial.println(WiFi.localIP());
}

void loop() {
  updateHeartbeat();

  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi desconectado, reintentando...");
    WiFi.reconnect();
    delay(2000);
    return;
  }

  unsigned long now = millis();

  // Refresca los LEDs verde/rojo con una lectura local frecuente, sin
  // esperar al intervalo de envío al servidor.
  if (now - lastLocalRead >= LOCAL_READ_INTERVAL_MS) {
    lastLocalRead = now;
    int raw = analogRead(GAS_SENSOR_PIN);
    float ppm = rawToPPM(raw);
    updateStatusLeds(ppm);
  }

  if (now - lastSend >= SEND_INTERVAL_MS) {
    lastSend = now;
    int raw = analogRead(GAS_SENSOR_PIN);
    float ppm = rawToPPM(raw);
    updateStatusLeds(ppm);
    sendReading(raw, ppm);
  }
}

void updateHeartbeat() {
  unsigned long now = millis();
  if (now - lastHeartbeatToggle >= HEARTBEAT_INTERVAL_MS) {
    lastHeartbeatToggle = now;
    heartbeatOn = !heartbeatOn;
    digitalWrite(LED_HEARTBEAT_PIN, heartbeatOn ? HIGH : LOW);
  }
}

void updateStatusLeds(float ppm) {
  bool dangerous = ppm >= DANGER_THRESHOLD_PPM;
  digitalWrite(LED_DANGER_PIN, dangerous ? HIGH : LOW);
  digitalWrite(LED_SAFE_PIN, dangerous ? LOW : HIGH);
}

// -------------------------------------------------------------------------
// IMPORTANTE: esta es una conversión de ejemplo, NO una calibración real.
// Cada sensor de gas (MQ-2, MQ-135, MQ-7, ...) tiene su propia curva
// Rs/Ro que depende del datasheet del fabricante y de una calibración en
// aire limpio. Sustituye esta función por la fórmula específica de tu
// sensor si necesitas valores de ppm precisos. Mientras tanto, esto
// entrega un valor proporcional a la lectura analógica (0-100 en un ESP32
// con ADC de 12 bits, 0-100 en un ESP8266 con ADC de 10 bits) que sirve
// para probar el flujo completo end-to-end.
// -------------------------------------------------------------------------
float rawToPPM(int raw) {
  #if defined(ESP32)
    const float ADC_MAX = 4095.0; // ADC de 12 bits
  #else
    const float ADC_MAX = 1023.0; // ADC de 10 bits (ESP8266)
  #endif
  return (raw / ADC_MAX) * 100.0;
}

void sendReading(int raw, float ppm) {
  JsonDocument doc;
  doc["gas_ppm"] = ppm;
  doc["raw_value"] = raw;
  doc["sensor_type"] = SENSOR_TYPE;
  doc["device_id"] = DEVICE_ID;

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

  if (statusCode > 0) {
    Serial.printf("POST /api/readings -> %d\n", statusCode);
    Serial.println(http.getString());
  } else {
    Serial.printf("Error enviando la lectura: %s\n", http.errorToString(statusCode).c_str());
  }

  http.end();
}
