import { createClient } from "@supabase/supabase-js";

// Server-only client. Uses the service_role key so it can read/write the
// `readings` table even though Row Level Security blocks the public/anon
// key. NEVER import this file from a "use client" component — the service
// role key must never reach the browser.
export function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error(
      "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables."
    );
  }

  return createClient(url, serviceKey, {
    auth: { persistSession: false },
  });
}

export type Reading = {
  id: number;
  created_at: string;
  device_id: string;
  sensor_type: string;
  gas_ppm: number;
  raw_value: number | null;
  is_dangerous: boolean;
  reading_cycle: number;
  is_digital: boolean;
};
