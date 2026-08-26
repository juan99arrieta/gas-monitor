import type { Reading } from "@/lib/supabase";
import { formatDateTime, formatPpm, relativeAge } from "@/lib/format";

export function StatusHero({
  analog,
  digitals,
  digitalColors,
  threshold,
  stale,
}: {
  analog: Reading | null;
  digitals: Reading[];
  digitalColors: Map<string, string>;
  threshold: number;
  stale: boolean;
}) {
  if (!analog && digitals.length === 0) {
    return (
      <div className="rounded-xl border p-6 sm:p-8" style={cardStyle}>
        <p style={{ color: "var(--text-secondary)" }}>
          Todavía no se ha recibido ninguna medición del Arduino.
        </p>
      </div>
    );
  }

  const dangerousDigitals = digitals.filter((d) => d.is_dangerous);
  const dangerous = Boolean(analog?.is_dangerous) || dangerousDigitals.length > 0;
  const statusColor = dangerous ? "var(--status-critical)" : "var(--status-good)";
  const statusLabel = dangerous ? "Peligro" : "Seguro";
  const icon = dangerous ? "⚠" : "✓";
  const deviceId = analog?.device_id ?? digitals[0]?.device_id ?? "";
  const freshest = [analog, ...digitals]
    .filter((r): r is Reading => r !== null)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];

  return (
    <div className="rounded-xl border p-6 sm:p-8" style={cardStyle}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium" style={{ color: "var(--text-secondary)" }}>
            {analog ? `${analog.sensor_type} (analógico)` : "Sensor analógico sin datos"} · {deviceId}
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-semibold leading-none" style={{ fontSize: "56px", color: "var(--text-primary)" }}>
              {analog ? formatPpm(analog.gas_ppm) : "—"}
            </span>
            <span style={{ color: "var(--text-secondary)" }}>{analog ? "/ 100" : "sin datos recientes"}</span>
          </div>
          {freshest && (
            <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>
              {formatDateTime(freshest.created_at)} · {relativeAge(freshest.created_at)}
            </p>
          )}
        </div>

        <div className="flex flex-col items-end gap-2">
          <span
            className="inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold"
            style={{
              color: statusColor,
              border: `1.5px solid ${statusColor}`,
              background: dangerous
                ? "color-mix(in srgb, var(--status-critical) 12%, transparent)"
                : "color-mix(in srgb, var(--status-good) 12%, transparent)",
            }}
          >
            <span aria-hidden>{icon}</span>
            {statusLabel}
          </span>
          <span className="text-xs" style={{ color: "var(--text-muted)" }}>
            Umbral de peligro: {formatPpm(threshold)} / 100
          </span>
        </div>
      </div>

      {dangerousDigitals.length > 0 && (
        <div
          className="mt-4 rounded-lg px-3 py-2 text-sm"
          style={{
            color: "var(--status-critical)",
            border: "1px solid var(--status-critical)",
            background: "color-mix(in srgb, var(--status-critical) 10%, transparent)",
          }}
        >
          <span aria-hidden>⚠</span>{" "}
          {dangerousDigitals.length === 1 ? "Sensor activado: " : "Sensores activados: "}
          {dangerousDigitals.map((r) => r.sensor_type).join(", ")}
        </div>
      )}

      {digitals.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-4 text-sm">
          {digitals.map((r) => (
            <span key={r.sensor_type} className="flex items-center gap-1.5" style={{ color: r.is_dangerous ? "var(--status-critical)" : "var(--text-secondary)" }}>
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: digitalColors.get(r.sensor_type) }} aria-hidden />
              {r.sensor_type}: <strong>{r.is_dangerous ? "Peligro" : "Seguro"}</strong>
            </span>
          ))}
        </div>
      )}

      {stale && (
        <div
          className="mt-4 rounded-lg px-3 py-2 text-sm"
          style={{
            color: "var(--status-warning)",
            border: "1px solid var(--status-warning)",
            background: "color-mix(in srgb, var(--status-warning) 10%, transparent)",
          }}
        >
          <span aria-hidden>⚠</span> No se han recibido datos nuevos recientemente.
          Revisa la conexión WiFi del Arduino.
        </div>
      )}
    </div>
  );
}

const cardStyle = {
  background: "var(--surface-1)",
  borderColor: "var(--border-hairline)",
};
