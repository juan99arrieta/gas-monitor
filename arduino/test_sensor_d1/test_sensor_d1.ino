/*
 * Prueba aislada del sensor conectado en D1 (ESP8266 / NodeMCU / Wemos D1
 * mini). No usa WiFi ni manda nada al servidor: solo lee el pin D1 y
 * muestra el valor crudo en el Monitor Serial, para verificar el
 * comportamiento físico del sensor (y calibrar su potenciómetro) antes de
 * integrarlo al sketch principal (gas_sensor.ino).
 *
 * Cómo usarla:
 *   1. Sube este sketch.
 *   2. Abre el Monitor Serial a 115200 baudios.
 *   3. En aire limpio, gira el potenciómetro del sensor hasta que su LED
 *      de a bordo esté apagado (deberías ver "seguro" abajo).
 *   4. Acércale gas o un encendedor sin llama: el LED del sensor debería
 *      encenderse, y aquí deberías ver el valor cambiar a "ACTIVADO".
 *      Si ves lo contrario (se activa aquí cuando el LED del sensor está
 *      apagado, o viceversa), cambia DO_ACTIVE_LOW más abajo.
 */

const int SENSOR_PIN = D2; // GPIO5 en NodeMCU/Wemos D1 mini

// La mayoría de módulos MQ con LM393 ponen DO en LOW cuando detectan gas
// (alarma "activa en bajo"). Cambia a false si tu módulo hace lo contrario.
const bool DO_ACTIVE_LOW = true;

const unsigned long READ_INTERVAL_MS = 300;
unsigned long lastRead = 0;

void setup() {
  Serial.begin(115200);
  delay(200);
  pinMode(SENSOR_PIN, INPUT);
  Serial.println("Prueba del sensor en D1 iniciada.");
}

void loop() {
  unsigned long now = millis();
  if (now - lastRead < READ_INTERVAL_MS) return;
  lastRead = now;

  int raw = digitalRead(SENSOR_PIN);
  bool activated = DO_ACTIVE_LOW ? (raw == LOW) : (raw == HIGH);

  Serial.printf(
      "D1 = %s (raw=%d)  ->  %s\n",
      raw == HIGH ? "HIGH" : "LOW",
      raw,
      activated ? "ACTIVADO (gas detectado)" : "seguro"
  );
}
