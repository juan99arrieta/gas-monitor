import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, type Reading } from "@/lib/supabase";
import { sendDangerAlert } from "@/lib/email";

export const dynamic = "force-dynamic";

const ALERT_COOLDOWN_MINUTES = Number(
  process.env.ALERT_COOLDOWN_MINUTES ?? "15"
);

function getDangerThreshold() {
  return Number(process.env.GAS_DANGER_THRESHOLD_PPM ?? "60");
}

// ---- POST: the Arduino/ESP32 calls this to submit a new reading ----------
export async function POST(req: NextRequest) {
  const apiKey = req.headers.get("x-api-key");
  if (!process.env.INGEST_API_KEY || apiKey !== process.env.INGEST_API_KEY) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { gas_ppm, raw_value, sensor_type, device_id, reading_cycle, is_digital } =
    (body ?? {}) as {
      gas_ppm?: number;
      raw_value?: number;
      sensor_type?: string;
      device_id?: string;
      reading_cycle?: number;
      is_digital?: boolean;
    };

  if (typeof gas_ppm !== "number" || Number.isNaN(gas_ppm)) {
    return NextResponse.json(
      { error: "'gas_ppm' (number) is required" },
      { status: 400 }
    );
  }

  const threshold = getDangerThreshold();
  const is_dangerous = gas_ppm >= threshold;

  let supabase;
  try {
    supabase = getSupabaseAdmin();
  } catch (err) {
    console.error("[readings][POST] config error:", err);
    return NextResponse.json(
      { error: "Server misconfigured: missing Supabase environment variables" },
      { status: 500 }
    );
  }

  const { data: inserted, error: insertError } = await supabase
    .from("readings")
    .insert({
      gas_ppm,
      raw_value: typeof raw_value === "number" ? raw_value : null,
      sensor_type: sensor_type || "MQ-2",
      device_id: device_id || "arduino-01",
      is_dangerous,
      reading_cycle: typeof reading_cycle === "number" ? reading_cycle : 0,
      is_digital: is_digital === true,
    })
    .select()
    .single();

  if (insertError || !inserted) {
    console.error("[readings][POST] insert error:", insertError);
    return NextResponse.json(
      { error: "Failed to store reading" },
      { status: 500 }
    );
  }

  await maybeSendAlert(inserted as Reading);

  return NextResponse.json({ ok: true, reading: inserted }, { status: 201 });
}

// Sends an email at most once per ALERT_COOLDOWN_MINUTES while the gas
// stays dangerous, and immediately again the next time it becomes
// dangerous after having been safe.
async function maybeSendAlert(reading: Reading) {
  let supabase;
  try {
    supabase = getSupabaseAdmin();
  } catch {
    return; // env not configured; ingestion still succeeded, just skip alerting
  }

  const { data: state } = await supabase
    .from("alert_state")
    .select("*")
    .eq("id", true)
    .maybeSingle();

  if (!reading.is_dangerous) {
    if (state?.was_dangerous) {
      await supabase
        .from("alert_state")
        .update({ was_dangerous: false })
        .eq("id", true);
    }
    return;
  }

  const lastAlertAt = state?.last_alert_at
    ? new Date(state.last_alert_at).getTime()
    : 0;
  const cooldownMs = ALERT_COOLDOWN_MINUTES * 60 * 1000;
  const shouldAlert =
    !state?.was_dangerous || Date.now() - lastAlertAt > cooldownMs;

  if (!shouldAlert) return;

  try {
    await sendDangerAlert(reading);
  } catch (err) {
    console.error("[readings][alert] failed to send email:", err);
  }

  await supabase
    .from("alert_state")
    .update({ was_dangerous: true, last_alert_at: new Date().toISOString() })
    .eq("id", true);
}

// ---- GET: the dashboard calls this to fetch recent history ---------------
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const limit = Math.min(
    Number(searchParams.get("limit") ?? "100") || 100,
    500
  );

  let supabase;
  try {
    supabase = getSupabaseAdmin();
  } catch (err) {
    console.error("[readings][GET] config error:", err);
    return NextResponse.json(
      { error: "Server misconfigured: missing Supabase environment variables" },
      { status: 500 }
    );
  }

  const { data, error } = await supabase
    .from("readings")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("[readings][GET] query error:", error);
    return NextResponse.json(
      { error: "Failed to load readings" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    readings: (data ?? []).reverse(), // oldest -> newest, easier for charting
    threshold_ppm: getDangerThreshold(),
  });
}
