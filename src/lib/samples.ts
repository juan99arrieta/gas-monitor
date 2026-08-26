import type { Reading } from "./supabase";

export type Sample = {
  cycle: number;
  device_id: string;
  created_at: string;
  // La única lectura analógica del ciclo (valor continuo 0-100), o null si
  // ese sensor no reportó en este ciclo (p. ej. se dañó o falló el envío).
  analog: Reading | null;
  // Las lecturas digitales del ciclo (cada una solo vale 0 o 100).
  digitals: Reading[];
};

// Readings sent by firmware from before the 3-sensor upgrade (or any manual
// test request) don't include `reading_cycle`, so the API defaults it to 0
// for all of them. Without a time check, every single-sensor reading ever
// sent by an old device would collapse into one giant "cycle 0" sample.
// Readings only join the same sample when they share `reading_cycle` AND
// arrived within this window of each other (comfortably more than the few
// seconds it takes to send 3 sequential POSTs, comfortably less than the
// SEND_INTERVAL_MS between cycles).
const SAME_CYCLE_WINDOW_MS = 8000;

// Each of the 3 sensors is sent as its own POST /api/readings request, so
// the 3 physical readings taken together in one Arduino loop() iteration
// arrive as 3 separate rows that only share `device_id` + `reading_cycle`.
// This regroups them back into one "sample" per cycle, splitting the
// analog sensor (continuous value) from the digital ones (safe/danger
// only). Expects `readings` sorted oldest -> newest (what GET
// /api/readings returns). If a sensor fails to report in a given cycle,
// its slot is simply missing/empty - the rest of the sample still renders.
export function buildSamples(readings: Reading[]): Sample[] {
  const openGroups = new Map<string, Reading[]>(); // device_id -> current open group
  const groups: Reading[][] = [];

  for (const r of readings) {
    const open = openGroups.get(r.device_id);
    const last = open?.[open.length - 1];
    const sameCycle = last && last.reading_cycle === r.reading_cycle;
    const withinWindow =
      last &&
      new Date(r.created_at).getTime() - new Date(last.created_at).getTime() <=
        SAME_CYCLE_WINDOW_MS;

    if (open && sameCycle && withinWindow) {
      open.push(r);
    } else {
      const group = [r];
      openGroups.set(r.device_id, group);
      groups.push(group);
    }
  }

  return groups.map((group) => {
    const analog = group.find((r) => !r.is_digital) ?? null;
    const digitals = group.filter((r) => r.is_digital);
    return {
      cycle: group[0].reading_cycle,
      device_id: group[0].device_id,
      created_at: group[group.length - 1].created_at,
      analog,
      digitals,
    };
  });
}

// Assigns a stable color (from --series-2/3) to each distinct digital
// sensor_type, in the order it first appears. --series-1 is reserved for
// the analog line. The Arduino sketch's sensor names are user-configured,
// so the frontend can't know them ahead of time.
const DIGITAL_SERIES_COLORS = ["var(--series-2)", "var(--series-3)"];

export function buildDigitalColorMap(samples: Sample[]): Map<string, string> {
  const colors = new Map<string, string>();
  for (const sample of samples) {
    for (const r of sample.digitals) {
      if (!colors.has(r.sensor_type)) {
        colors.set(
          r.sensor_type,
          DIGITAL_SERIES_COLORS[colors.size % DIGITAL_SERIES_COLORS.length]
        );
      }
    }
  }
  return colors;
}

// Most recent reading per sensor_type across the whole (unwindowed) history,
// so the dashboard can keep showing a sensor's last known status even if it
// stopped reporting a few cycles ago (or the analog sensor is the one that
// failed) instead of hiding everything just because one sensor is down.
export function latestBySensor(readings: Reading[]): Map<string, Reading> {
  const latest = new Map<string, Reading>();
  for (const r of readings) {
    latest.set(r.sensor_type, r); // readings sorted oldest -> newest, last write wins
  }
  return latest;
}
