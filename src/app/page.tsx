"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import type { Reading } from "@/lib/supabase";
import { buildSamples, buildDigitalColorMap, latestBySensor } from "@/lib/samples";
import { StatusHero } from "@/components/StatusHero";
import { GasChart } from "@/components/GasChart";
import { secondsSince } from "@/lib/format";

const POLL_MS = 5000;
const STALE_AFTER_S = 120;

export default function Home() {
  const [readings, setReadings] = useState<Reading[]>([]);
  const [threshold, setThreshold] = useState(60);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/readings?limit=100", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setReadings(data.readings ?? []);
      setThreshold(data.threshold_ppm ?? 60);
      setError(null);
    } catch (err) {
      console.error(err);
      setError("No se pudo conectar con el servidor.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initial = setTimeout(load, 0);
    const id = setInterval(load, POLL_MS);
    return () => {
      clearTimeout(initial);
      clearInterval(id);
    };
  }, [load]);

  const samples = useMemo(() => buildSamples(readings), [readings]);
  const digitalColors = useMemo(() => buildDigitalColorMap(samples), [samples]);

  // Estado "actual" por sensor, independiente de las muestras: si un sensor
  // deja de reportar, los demás siguen mostrando su última info en vez de
  // desaparecer todos juntos.
  const latest = useMemo(() => latestBySensor(readings), [readings]);
  const latestValues = useMemo(() => Array.from(latest.values()), [latest]);
  const latestAnalog = latestValues.find((r) => !r.is_digital) ?? null;
  const latestDigitals = latestValues.filter((r) => r.is_digital);

  const freshestAt = latestValues.reduce<string | null>((max, r) => {
    if (!max || new Date(r.created_at).getTime() > new Date(max).getTime()) return r.created_at;
    return max;
  }, null);
  const stale = freshestAt ? secondsSince(freshestAt) > STALE_AFTER_S : false;

  return (
    <main
      className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6"
      style={{ color: "var(--text-primary)" }}
    >
      <header>
        <h1 className="text-xl font-semibold">Monitor de gases</h1>
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Datos en vivo de los 3 sensores conectados al Arduino/ESP · se actualiza cada{" "}
          {POLL_MS / 1000}s
        </p>
      </header>

      {error && (
        <div
          className="rounded-lg px-3 py-2 text-sm"
          style={{
            color: "var(--status-critical)",
            border: "1px solid var(--status-critical)",
          }}
        >
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ color: "var(--text-muted)" }}>Cargando…</div>
      ) : (
        <>
          <StatusHero
            analog={latestAnalog}
            digitals={latestDigitals}
            digitalColors={digitalColors}
            threshold={threshold}
            stale={stale}
          />
          <GasChart samples={samples} threshold={threshold} />
        </>
      )}

      <footer className="mt-auto pt-6 text-xs" style={{ color: "var(--text-muted)" }}>
        Endpoint de ingesta: <code>POST /api/readings</code> · última consulta{" "}
        automática cada {POLL_MS / 1000} segundos.
      </footer>
    </main>
  );
}
