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

// Each of the 3 sensors is sent as its own POST /api/readings request, so
// the 3 physical readings taken together in one Arduino loop() iteration
// arrive as 3 separate rows that only share `device_id` + `reading_cycle`.
// This regroups them back into one "sample" per cycle so the dashboard can
// show a single average plus a per-sensor breakdown.
export function buildSamples(readings: Reading[]): Sample[] {
  const groups = new Map<string, Reading[]>();

  for (const r of readings) {
    const key = `${r.device_id}::${r.reading_cycle}`;
    const group = groups.get(key);
    if (group) group.push(r);
    else groups.set(key, [r]);
  }

  return Array.from(groups.values()).map((group) => {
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
