# Monitor de gases — dashboard en Vercel

Dashboard en vivo que muestra la lectura de un sensor de gas analógico y
el estado de otros 2 sensores digitales, conectados a un Arduino con
módulo WiFi (ESP8266 / ESP32).

```
Arduino/ESP  --HTTP POST-->  /api/readings  --guarda en-->  Supabase (Postgres)
                                                                   |
Navegador  <--polling cada 5s--  /api/readings  <-------------------+
```

Vercel no mantiene memoria entre peticiones (es "serverless"), así que las
mediciones se guardan en una base de datos Postgres gratuita en Supabase.
El dashboard consulta esa base de datos, no habla directamente con el
Arduino.

## 1. Crear el proyecto en Supabase

1. Ve a [supabase.com](https://supabase.com), crea una cuenta gratuita y un
   nuevo proyecto (elige una región cercana, ej. São Paulo).
2. Cuando el proyecto esté listo, entra a **SQL Editor -> New query**, pega
   el contenido de [`supabase/schema.sql`](./supabase/schema.sql) y
   ejecútalo. Esto crea la tabla `readings` (mediciones) y `alert_state`
   (para no spamear correos de alerta). Si ya tenías la tabla `readings`
   creada de antes, en vez de todo el script corre solo las líneas
   `alter table ... add column if not exists ...` que están comentadas
   ahí mismo (una para `reading_cycle`, otra para `is_digital`).
3. Ve a **Project Settings -> API** y copia dos valores:
   - **Project URL** -> será `SUPABASE_URL`
   - **service_role key** (no la `anon` key) -> será
     `SUPABASE_SERVICE_ROLE_KEY`. Esta clave es secreta: solo se usa en el
     servidor (las rutas de API de Next.js), nunca en el navegador.

## 2. (Opcional) Alertas por correo con Resend

Si quieres recibir un correo cuando se detecte un nivel peligroso:

1. Crea una cuenta gratuita en [resend.com](https://resend.com).
2. Genera una API key -> será `RESEND_API_KEY`.
3. Para pruebas rápidas puedes dejar `ALERT_EMAIL_FROM=alerts@resend.dev`
   (dominio de pruebas de Resend). Para producción, verifica tu propio
   dominio en Resend y úsalo en `ALERT_EMAIL_FROM`.
4. Define `ALERT_EMAIL_TO` con tu correo (ej. juanc.arrietaa@gmail.com).

Si no configuras Resend, el dashboard funciona igual: solo se omiten los
correos de alerta (queda un aviso en los logs de Vercel).

## 3. Variables de entorno en Vercel

En tu proyecto de Vercel: **Settings -> Environment Variables**, agrega
(usa [`.env.example`](./.env.example) como referencia):

| Variable | Valor |
|---|---|
| `SUPABASE_URL` | del paso 1 |
| `SUPABASE_SERVICE_ROLE_KEY` | del paso 1 |
| `INGEST_API_KEY` | un string aleatorio largo, ej. genera uno con `openssl rand -hex 32` |
| `GAS_DANGER_THRESHOLD_PPM` | umbral (0-100, escala normalizada del sensor) a partir del cual se considera peligroso (ej. `60`) |
| `RESEND_API_KEY` | del paso 2 (opcional) |
| `ALERT_EMAIL_TO` | tu correo (opcional) |
| `ALERT_EMAIL_FROM` | `alerts@resend.dev` o tu dominio verificado (opcional) |
| `ALERT_COOLDOWN_MINUTES` | minutos entre correos de alerta mientras siga peligroso (ej. `15`) |

`INGEST_API_KEY` es la "contraseña" que el Arduino debe enviar en cada
petición para que nadie más pueda mandar datos falsos al dashboard.

## 4. Desplegar en Vercel

Como ya tienes cuenta en Vercel:

1. Sube este proyecto a un repositorio de GitHub (o usa `vercel` CLI
   directamente desde esta carpeta: `npx vercel`).
2. En Vercel: **Add New -> Project**, importa el repositorio.
3. Antes del primer deploy (o justo después, y vuelve a desplegar),
   agrega las variables de entorno del paso 3.
4. Despliega. Tu dashboard quedará en `https://tu-proyecto.vercel.app`.

## 5. Configurar el Arduino/ESP (3 sensores, 1 LED)

Este sketch lee 3 sensores de gas MQ-x y controla un único LED de estado.
En un ESP8266 (NodeMCU/Wemos D1 mini o D1 R2) solo hay **un** pin
analógico físico (`A0`), así que el diseño es:

- **Sensor 1**: salida analógica (`AO`) → `A0`. Da un valor continuo 0-100.
- **Sensores 2 y 3**: salida digital (`DO`) → `D5` y `D6`. Los módulos MQ
  traen un comparador LM393 integrado que ya decide "gas / no gas" contra
  un umbral que tú ajustas con el potenciómetro del propio módulo, y solo
  entregan HIGH/LOW. Por eso en el dashboard esos 2 sensores solo pueden
  valer 0 (seguro) o 100 (activado), sin valores intermedios.
- **LED de estado** → `D7`. Único LED, con 3 comportamientos:
  - **Apagado**: el último envío al servidor falló (o no hay WiFi).
  - **Encendido fijo**: enviando correctamente y ninguna lectura en peligro.
  - **Parpadeando cada 0.5s**: enviando correctamente y alguna lectura está
    en zona de peligro. Si vuelve a fallar el envío, se apaga de
    inmediato; si la lectura vuelve a zona segura, se apaga 1 segundo y
    luego queda encendido fijo (para que notes el cambio de estado).
- `D5`, `D6` y `D7` son, en esta placa, los únicos 3 pines digitales
  confirmados sanos (el resto se dañaron por probarlos con 5V en vez de
  3.3V) — por eso alcanzan justo para 2 sensores + 1 LED. Si tu placa está
  sana, puedes usar cualquier otro pin digital libre.
- Si usas ESP32 en vez de ESP8266, tiene varios pines ADC libres (32, 33,
  34...) y puedes conectar los 3 sensores por su salida analógica para
  tener las 3 curvas continuas; el sketch detecta la placa automáticamente
  pero tendrías que cambiar `readAllSensors()` para usar `analogRead()` en
  los sensores 2 y 3 (está comentado en el código dónde).

Pasos:

1. Abre [`arduino/gas_sensor/gas_sensor.ino`](./arduino/gas_sensor/gas_sensor.ino)
   en el IDE de Arduino (ábrelo desde esa carpeta, no muevas el `.ino`
   fuera de ella).
2. Instala la librería **ArduinoJson** desde el Library Manager.
3. Si usas ESP32 o ESP8266 por primera vez, instala el core de la placa
   correspondiente desde el Boards Manager ("esp32 by Espressif Systems" o
   "esp8266 by ESP8266 Community"). Para una placa con forma de Arduino
   Uno, selecciona **LOLIN(WEMOS) D1 R2 & mini** en Tools -> Board.
4. Edita al inicio del archivo:
   - `WIFI_SSID` / `WIFI_PASSWORD`: tu red WiFi.
   - `SERVER_HOST`: tu dominio de Vercel, ej. `tu-proyecto.vercel.app`
     (sin `https://` ni `/` al final).
   - `API_KEY`: el mismo valor que pusiste en `INGEST_API_KEY` en Vercel.
   - `SENSOR_TYPE_1/2/3`: el nombre de cada sensor (ej. `MQ-2`, `MQ-7`,
     `MQ-135`), tal como quieres que aparezca en el dashboard.
5. Conecta el sensor 1 al pin analógico (`A0`), el `DO` de los sensores 2
   y 3 a `D5` y `D6`, y el LED (con su resistencia en serie) a `D7`
   (VCC/GND de los 3 sensores según su datasheet).
6. En aire limpio, gira el potenciómetro de los sensores 2 y 3 hasta que su
   LED de a bordo quede apagado. Acerca gas (o un encendedor sin llama) y
   confirma en qué estado del pin `DO` se enciende ese LED: si el LED se
   enciende y el dashboard NO marca peligro (o viceversa), invierte
   `DO_ACTIVE_LOW_2` / `DO_ACTIVE_LOW_3` en el sketch.
7. Sube el sketch y abre el Monitor Serial (115200 baudios) para confirmar
   que se conecta al WiFi y que cada uno de los 3 envíos por ciclo responde
   `201` — vas a ver las 3 lecturas del ciclo impresas juntas antes de cada
   tanda de envíos.

**IMPORTANTE sobre las pruebas de continuidad:** los pines del ESP8266 son
de 3.3V, no toleran 5V. Si necesitas volver a probar qué pines están sanos,
usa siempre un jumper desde el pin `3V3` de la placa, nunca desde 5V/VIN —
así fue como se dañaron los pines que ya no se usan aquí.

**Nota sobre el valor del sensor:** el sensor 1 ya trae su propia
circuitería y entrega un valor normalizado de 0 a 100 (no partes por
millón reales) — la función `rawToPPM()` en el sketch simplemente lo
escala a ese rango. El dashboard y la API tratan ese valor como
`gas_ppm` por compatibilidad con el esquema, pero se muestra e interpreta
como 0-100. `GAS_DANGER_THRESHOLD_PPM` (por defecto `60`) usa esa misma
escala, y como los sensores 2 y 3 solo valen 0 o 100, cualquier umbral
menor a 100 los pone "en peligro" apenas su `DO` se activa.

## 6. Ver el dashboard

Abre tu URL de Vercel. Verás:

- El **valor del sensor analógico** (escala 0-100) como cifra principal,
  con un indicador de **Seguro** / **Peligro**, y el estado de cada sensor
  digital (Seguro/Peligro) por separado.
- Una sola gráfica que combina: la **línea continua** del sensor analógico
  en el tiempo (con el umbral de peligro marcado), y debajo, una **franja
  de estado** por cada sensor digital (verde = seguro, rojo = peligro, gris
  = sin datos ese ciclo).
- Un botón "Ver tabla" para inspeccionar las lecturas crudas de los 3
  sensores lado a lado.
- Si un sensor deja de reportar (se daña o falla su envío), el dashboard
  sigue mostrando la información de los demás con normalidad — no bloquea
  ni oculta todo por un sensor caído.
- Actualización automática cada 5 segundos (no necesitas recargar la
  página).

## Desarrollo local

```bash
npm install
cp .env.example .env.local   # y completa los valores
npm run dev
```

Para probar el endpoint de ingesta sin el Arduino (simula los 3 sensores
de un mismo ciclo con `reading_cycle: 1`; `is_digital` le dice al
dashboard si dibujar línea continua o franja de estado):

```bash
curl -X POST http://localhost:3000/api/readings \
  -H "Content-Type: application/json" \
  -H "x-api-key: TU_INGEST_API_KEY" \
  -d '{"gas_ppm": 42.5, "raw_value": 512, "sensor_type": "MQ-2", "device_id": "arduino-01", "reading_cycle": 1, "is_digital": false}'

curl -X POST http://localhost:3000/api/readings \
  -H "Content-Type: application/json" \
  -H "x-api-key: TU_INGEST_API_KEY" \
  -d '{"gas_ppm": 0, "raw_value": 1, "sensor_type": "MQ-7", "device_id": "arduino-01", "reading_cycle": 1, "is_digital": true}'

curl -X POST http://localhost:3000/api/readings \
  -H "Content-Type: application/json" \
  -H "x-api-key: TU_INGEST_API_KEY" \
  -d '{"gas_ppm": 100, "raw_value": 0, "sensor_type": "MQ-135", "device_id": "arduino-01", "reading_cycle": 1, "is_digital": true}'
# nota: "gas_ppm" en realidad va de 0 a 100 (escala normalizada del sensor;
# los sensores digitales solo valen 0 o 100)
```

## Estructura del proyecto

```
src/app/page.tsx                 -> dashboard (UI)
src/app/api/readings/route.ts    -> POST (ingesta) / GET (historial)
src/app/api/readings/latest/route.ts -> GET última lectura
src/lib/supabase.ts              -> cliente de Supabase (server-only)
src/lib/samples.ts               -> agrupa las 3 lecturas de un mismo reading_cycle en una "muestra" (analog + digitals)
src/lib/email.ts                 -> envío de alertas por correo (Resend)
src/components/                  -> StatusHero (estado analógico + digitales), GasChart (línea analógica + franjas de estado)
supabase/schema.sql              -> SQL para crear las tablas
arduino/gas_sensor/gas_sensor.ino -> firmware del Arduino/ESP (3 sensores, 1 LED)
arduino/test_pins_d0_d10/        -> sketch de diagnóstico: escanea D0-D8 con un jumper
arduino/test_sensor_d1/          -> sketch de diagnóstico: lee un solo pin digital
```

## Próximos pasos posibles

- Soportar varios dispositivos a la vez (ya existe `device_id` en el
  esquema, solo falta filtrar por dispositivo en el dashboard).
- Autenticación si el dashboard va a ser público y quieres restringir el
  acceso.
- Notificaciones push o a Telegram/WhatsApp además del correo.
