// Sends synthetic gas readings to POST /api/readings, same as the real
// Arduino would. Useful to populate the dashboard with test data.
//
// Usage (PowerShell):
//   $env:BASE_URL="https://gas-monitor-five.vercel.app"
//   $env:INGEST_API_KEY="tu-ingest-api-key"
//   node scripts/seed.mjs --count 60 --interval 500
//
// Flags (values are on the sensor's normalized 0-100 scale):
//   --count     N readings to send (default 50)
//   --interval  ms to wait between requests (default 500)
//   --baseline  baseline value around which readings fluctuate (default 30)
//   --spike-every  send a value above the danger threshold every N readings, 0 disables (default 15)

const BASE_URL = process.env.BASE_URL;
const INGEST_API_KEY = process.env.INGEST_API_KEY;

if (!BASE_URL || !INGEST_API_KEY) {
  console.error("Missing BASE_URL or INGEST_API_KEY environment variables.");
  console.error(
    'PowerShell: $env:BASE_URL="https://tu-app.vercel.app"; $env:INGEST_API_KEY="tu-key"'
  );
  process.exit(1);
}

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 ? Number(process.argv[i + 1]) : fallback;
}

const count = arg("count", 50);
const interval = arg("interval", 500);
const baseline = arg("baseline", 30);
const spikeEvery = arg("spike-every", 15);

function randomReading(i) {
  const isSpike = spikeEvery > 0 && (i + 1) % spikeEvery === 0;
  const noise = (Math.random() - 0.5) * 10; // +/-5
  const gas_ppm = isSpike
    ? 65 + Math.random() * 35 // above the default 60/100 threshold, capped near 100
    : Math.min(100, Math.max(0, baseline + noise));

  return {
    gas_ppm: Number(gas_ppm.toFixed(1)),
    raw_value: Math.round((gas_ppm / 100) * 1023), // fake analog raw value (10-bit ADC)
    sensor_type: "MQ-2",
    device_id: "arduino-01",
  };
}

async function main() {
  console.log(`Enviando ${count} lecturas a ${BASE_URL}/api/readings...`);

  for (let i = 0; i < count; i++) {
    const reading = randomReading(i);
    try {
      const res = await fetch(`${BASE_URL}/api/readings`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": INGEST_API_KEY,
        },
        body: JSON.stringify(reading),
      });

      if (!res.ok) {
        const text = await res.text();
        console.error(`[${i + 1}/${count}] HTTP ${res.status}: ${text}`);
      } else {
        console.log(`[${i + 1}/${count}] gas_ppm=${reading.gas_ppm}`);
      }
    } catch (err) {
      console.error(`[${i + 1}/${count}] fetch error:`, err.message);
    }

    if (i < count - 1) await new Promise((r) => setTimeout(r, interval));
  }

  console.log("Listo.");
}

main();
