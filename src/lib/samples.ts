import type { Reading } from "./supabase";

export type Sample = {
  cycle: number;
  device_id: string;
  created_at: string;
  readings: Reading[];
  average: number;
  isDangerous: boolean;
  dangerousReadings: Reading[];
};

// Readings sent by firmware from before the 3-sensor upgrade (or any manual
// test request) don't include `reading_cycle`, so the API defaults it to 0
// for all of them. Without a time check, every single-sensor reading ever
// sent by an old device would collapse into one giant "cycle 0" sample.
// Readings only join the same sample when they share `reading_cycle` AND
// arrived within this window of each other (comfortably more than the few
// seconds it takes to send 3 sequential POSTs, comfortably less than the
// 10s SEND_INTERVAL_MS between cycles).
const SAME_CYCLE_WINDOW_MS = 8000;

// Each of the 3 sensors is sent as its own POST /api/readings request, so
// the 3 physical readings taken together in one Arduino loop() iteration
// arrive as 3 separate rows that only share `device_id` + `reading_cycle`.
// This regroups them back into one "sample" per cycle so the dashboard can
// show a single average plus a per-sensor breakdown. Expects `readings`
// sorted oldest -> newest (what GET /api/readings returns).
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
    const dangerousReadings = group.filter((r) => r.is_dangerous);
    const average = group.reduce((sum, r) => sum + r.gas_ppm, 0) / group.length;
    return {
      cycle: group[0].reading_cycle,
      device_id: group[0].device_id,
      created_at: group[group.length - 1].created_at,
      readings: group,
      average,
      isDangerous: dangerousReadings.length > 0,
      dangerousReadings,
    };
  });
}

// Assigns a stable color (from --series-1/2/3) to each distinct sensor_type,
// in the order it first appears. The Arduino sketch's sensor names are
// user-configured, so the frontend can't know them ahead of time.
const SERIES_COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];

export function buildSensorColorMap(samples: Sample[]): Map<string, string> {
  const colors = new Map<string, string>();
  for (const sample of samples) {
    for (const r of sample.readings) {
      if (!colors.has(r.sensor_type)) {
        colors.set(r.sensor_type, SERIES_COLORS[colors.size % SERIES_COLORS.length]);
      }
    }
  }
  return colors;
}
