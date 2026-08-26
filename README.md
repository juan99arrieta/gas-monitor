# Monitor de gases — dashboard en Vercel

Dashboard en vivo que muestra el promedio y el detalle de 3 sensores de
gas conectados a un Arduino con módulo WiFi (ESP8266 / ESP32).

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
   creada de antes (versión de un solo sensor), en vez de todo el script
   corre solo la línea `alter table ... add column if not exists
   reading_cycle ...` que está comentada ahí mismo.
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

## 5. Configurar el Arduino/ESP (3 sensores)

Este sketch lee 3 sensores de gas MQ-x. En un ESP8266 (NodeMCU/Wemos D1
mini) solo hay **un** pin analógico físico (`A0`), así que el diseño es:

- **Sensor 1**: salida analógica (`AO`) → `A0`. Da un valor continuo 0-100.
- **Sensores 2 y 3**: salida digital (`DO`) → `D1` y `D2`. Los módulos MQ
  traen un comparador LM393 integrado que ya decide "gas / no gas" contra
  un umbral que tú ajustas con el potenciómetro del propio módulo, y solo
  entregan HIGH/LOW. Por eso en el dashboard esos 2 sensores solo pueden
  valer 0 (seguro) o 100 (activado), sin valores intermedios.
- Si usas ESP32 en vez de ESP8266, tiene varios pines ADC libres (32, 33,
  34...) y puedes conectar los 3 sensores por su salida analógica para
  tener las 3 curvas continuas; el sketch detecta la placa automáticamente
  pero tendrías que cambiar `readAllSensors()` para usar `analogRead()` en
  los sensores 2 y 3 (está comentado en el código dónde).

Pasos:

1. Abre [`arduino/gas_sensor.ino`](./arduino/gas_sensor.ino) en el IDE de
   Arduino.
2. Instala la librería **ArduinoJson** desde el Library Manager.
3. Si usas ESP32 o ESP8266 por primera vez, instala el core de la placa
   correspondiente desde el Boards Manager ("esp32 by Espressif Systems" o
   "esp8266 by ESP8266 Community").
4. Edita al inicio del archivo:
   - `WIFI_SSID` / `WIFI_PASSWORD`: tu red WiFi.
   - `SERVER_HOST`: tu dominio de Vercel, ej. `tu-proyecto.vercel.app`
     (sin `https://` ni `/` al final).
   - `API_KEY`: el mismo valor que pusiste en `INGEST_API_KEY` en Vercel.
   - `SENSOR_TYPE_1/2/3`: el nombre de cada sensor (ej. `MQ-2`, `MQ-7`,
     `MQ-135`), tal como quieres que aparezca en el dashboard.
5. Conecta el sensor 1 al pin analógico (`A0`), y el `DO` de los sensores 2
   y 3 a `D1` y `D2` respectivamente (VCC/GND de los 3 según su datasheet).
6. En aire limpio, gira el potenciómetro de los sensores 2 y 3 hasta que su
   LED de a bordo quede apagado. Acerca gas (o un encendedor sin llama) y
   confirma en qué estado del pin `DO` se enciende ese LED: si el LED se
   enciende y el dashboard NO marca peligro (o viceversa), invierte
   `DO_ACTIVE_LOW_2` / `DO_ACTIVE_LOW_3` en el sketch.
7. Sube el sketch y abre el Monitor Serial (115200 baudios) para confirmar
   que se conecta al WiFi y que cada uno de los 3 envíos por ciclo responde
   `201`.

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

- El **promedio de los 3 sensores** (escala 0-100), con un indicador de
  **Seguro** / **Peligro** y, si algún sensor supera el umbral, cuál es y
  qué valor alcanzó.
- Una gráfica del **promedio** en el tiempo, marcando con una etiqueta roja
  los ciclos donde algún sensor estuvo en peligro (y cuál fue).
- Una segunda gráfica con **las 3 lecturas por separado**, una línea de
  color por sensor, con leyenda y tabla detallada.
- Un botón "Ver tabla" en cada gráfica para inspeccionar las lecturas
  crudas.
- Actualización automática cada 5 segundos (no necesitas recargar la
  página).

## Desarrollo local

```bash
npm install
cp .env.example .env.local   # y completa los valores
npm run dev
```

Para probar el endpoint de ingesta sin el Arduino (simula los 3 sensores
de un mismo ciclo con `reading_cycle: 1`):

```bash
curl -X POST http://localhost:3000/api/readings \
  -H "Content-Type: application/json" \
  -H "x-api-key: TU_INGEST_API_KEY" \
  -d '{"gas_ppm": 42.5, "raw_value": 512, "sensor_type": "MQ-2", "device_id": "arduino-01", "reading_cycle": 1}'

curl -X POST http://localhost:3000/api/readings \
  -H "Content-Type: application/json" \
  -H "x-api-key: TU_INGEST_API_KEY" \
  -d '{"gas_ppm": 0, "raw_value": 1, "sensor_type": "MQ-7", "device_id": "arduino-01", "reading_cycle": 1}'

curl -X POST http://localhost:3000/api/readings \
  -H "Content-Type: application/json" \
  -H "x-api-key: TU_INGEST_API_KEY" \
  -d '{"gas_ppm": 100, "raw_value": 0, "sensor_type": "MQ-135", "device_id": "arduino-01", "reading_cycle": 1}'
# nota: "gas_ppm" en realidad va de 0 a 100 (escala normalizada del sensor)
```

## Estructura del proyecto

```
src/app/page.tsx                 -> dashboard (UI)
src/app/api/readings/route.ts    -> POST (ingesta) / GET (historial)
src/app/api/readings/latest/route.ts -> GET última lectura
src/lib/supabase.ts              -> cliente de Supabase (server-only)
src/lib/samples.ts               -> agrupa las 3 lecturas de un mismo reading_cycle en una "muestra"
src/lib/email.ts                 -> envío de alertas por correo (Resend)
src/components/                  -> StatusHero (estado + promedio), AverageChart (gráfica promedio), SensorsChart (gráfica de las 3 lecturas)
supabase/schema.sql              -> SQL para crear las tablas
arduino/gas_sensor.ino           -> firmware del Arduino/ESP (3 sensores)
```

## Próximos pasos posibles

- Soportar varios dispositivos a la vez (ya existe `device_id` en el
  esquema, solo falta filtrar por dispositivo en el dashboard).
- Autenticación si el dashboard va a ser público y quieres restringir el
  acceso.
- Notificaciones push o a Telegram/WhatsApp además del correo.
