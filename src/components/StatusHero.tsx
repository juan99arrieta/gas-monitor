import type { Reading } from "@/lib/supabase";
import { formatDateTime, formatPpm, relativeAge } from "@/lib/format";

export function StatusHero({
  reading,
  threshold,
  stale,
}: {
  reading: Reading | null;
  threshold: number;
  stale: boolean;
}) {
  if (!reading) {
    return (
      <div className="rounded-xl border p-6 sm:p-8" style={cardStyle}>
        <p style={{ color: "var(--text-secondary)" }}>
          Todavía no se ha recibido ninguna medición del Arduino.
        </p>
      </div>
    );
  }

  const dangerous = reading.is_dangerous;
  const statusColor = dangerous ? "var(--status-critical)" : "var(--status-good)";
  const statusLabel = dangerous ? "Peligro" : "Seguro";
  const icon = dangerous ? "⚠" : "✓";

  return (
    <div className="rounded-xl border p-6 sm:p-8" style={cardStyle}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p
            className="text-sm font-medium"
            style={{ color: "var(--text-secondary)" }}
          >
            Última medición · {reading.sensor_type} · {reading.device_id}
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className="font-semibold leading-none"
              style={{ fontSize: "56px", color: "var(--text-primary)" }}
            >
              {formatPpm(reading.gas_ppm)}
            </span>
            <span style={{ color: "var(--text-secondary)" }}>/ 100</span>
          </div>
          <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>
            {formatDateTime(reading.created_at)} · {relativeAge(reading.created_at)}
          </p>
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
