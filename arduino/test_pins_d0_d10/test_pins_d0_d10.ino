/*
 * Escáner de pines D0-D8 (ESP8266). Muestra el estado HIGH/LOW de los
 * pines a la vez, dos veces por segundo, para que puedas ir tocando cada
 * uno con un jumper sin tener que resubir código cada vez.
 *
 * CÓMO PROBAR CADA PIN (IMPORTANTE):
 *   - El jumper de prueba SIEMPRE debe venir del pin "3V3" de la placa.
 *     NUNCA uses el pin de 5V/VIN para esto: el ESP8266 no tolera 5V en
 *     sus GPIO y lo puede dañar permanentemente (probablemente así se
 *     dañaron los pines anteriores).
 *   - Un pin sano y sin nada conectado normalmente flota (lee HIGH o LOW
 *     de forma inestable/aleatoria, puede cambiar solo). Al tocarlo con el
 *     jumper de 3V3 debería fijarse en HIGH de inmediato y de forma
 *     estable. Si no cambia nunca, o si ya está fijo en un valor sin tocar
 *     nada, ese pin está sospechoso.
 *
 * IMPORTANTE - por qué RX/TX (GPIO3/GPIO1) NO están en esta lista: son los
 * mismos pines que usa el chip USB-Serial para hablar con el Monitor
 * Serial. Poner el TX en modo INPUT le quita a UART el control de esa
 * línea mientras el sketch está corriendo, lo que corrompe la señal que
 * llega al PC y puede colgar o crashear el Monitor Serial del IDE (esto es
 * justo lo que pasó con la versión anterior de este sketch). No hay forma
 * segura de probar RX/TX con jumper mientras usas el Monitor Serial - si
 * necesitas confirmarlos, tendría que ser con un sketch que no use
 * Serial.begin() en absoluto, o con un multímetro.
 */

const int NUM_PINS = 9;
const uint8_t PINS[NUM_PINS] = {D0, D1, D2, D3, D4, D5, D6, D7, D8};
const char *LABELS[NUM_PINS] = {
    "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8"
};

void setup() {
  Serial.begin(115200);
  delay(200);
  for (int i = 0; i < NUM_PINS; i++) {
    pinMode(PINS[i], INPUT);
  }
  Serial.println();
  Serial.println("Escaner de pines D0-D8 iniciado.");
  Serial.println("Jumper de prueba SIEMPRE desde 3V3, nunca desde 5V.");
  Serial.println("(RX/TX no se prueban aqui - ver comentario del archivo.)");
  Serial.println();
}

void loop() {
  for (int i = 0; i < NUM_PINS; i++) {
    int value = digitalRead(PINS[i]);
    Serial.printf("%-3s:%-4s  ", LABELS[i], value == HIGH ? "HIGH" : "LOW");
  }
  Serial.println();
  delay(500);
}
