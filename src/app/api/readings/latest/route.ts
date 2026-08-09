import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// Convenience endpoint: just the single most recent reading.
export async function GET() {
  let supabase;
  try {
    supabase = getSupabaseAdmin();
  } catch (err) {
    console.error("[readings/latest][GET] config error:", err);
    return NextResponse.json(
      { error: "Server misconfigured: missing Supabase environment variables" },
      { status: 500 }
    );
  }

  const { data, error } = await supabase
    .from("readings")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("[readings/latest][GET] query error:", error);
    return NextResponse.json(
      { error: "Failed to load latest reading" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    reading: data ?? null,
    threshold_ppm: Number(process.env.GAS_DANGER_THRESHOLD_PPM ?? "300"),
  });
}
