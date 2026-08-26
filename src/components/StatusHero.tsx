import type { Sample } from "@/lib/samples";
import { formatDateTime, formatPpm, relativeAge } from "@/lib/format";

export function StatusHero({
  sample,
  threshold,
  stale,
}: {
  sample: Sample | null;
  threshold: number;
  stale: boolean;
}) {
  if (!sample) {
    return (
      <div className="rounded-xl border p-6 sm:p-8" style={cardStyle}>
        <p style={{ color: "var(--text-secondary)" }}>
          Todavía no se ha recibido ninguna medición del Arduino.
        </p>
      </div>
    );
  }

  const dangerous = sample.isDangerous;
  const statusColor = dangerous ? "var(--status-critical)" : "var(--status-good)";
  const statusLabel = dangerous ? "Peligro" : "Seguro";
  const icon = dangerous ? "⚠" : "✓";

  return (
    <div className="rounded-xl border p-6 sm:p-8" style={cardStyle}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium" style={{ color: "var(--text-secondary)" }}>
            Promedio de {sample.readings.length}{" "}
            {sample.readings.length === 1 ? "sensor" : "sensores"} · {sample.device_id}
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-semibold leading-none" style={{ fontSize: "56px", color: "var(--text-primary)" }}>
              {formatPpm(sample.average)}
            </span>
            <span style={{ color: "var(--text-secondary)" }}>/ 100</span>
          </div>
          <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>
            {formatDateTime(sample.created_at)} · {relativeAge(sample.created_at)}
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

      {dangerous && (
        <div
          className="mt-4 rounded-lg px-3 py-2 text-sm"
          style={{
            color: "var(--status-critical)",
            border: "1px solid var(--status-critical)",
            background: "color-mix(in srgb, var(--status-critical) 10%, transparent)",
          }}
        >
          <span aria-hidden>⚠</span>{" "}
          {sample.dangerousReadings.length === 1 ? "Sensor por encima del umbral: " : "Sensores por encima del umbral: "}
          {sample.dangerousReadings
            .map((r) => `${r.sensor_type} (${formatPpm(r.gas_ppm)})`)
            .join(", ")}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-4 text-sm">
        {sample.readings.map((r) => (
          <span key={r.sensor_type} style={{ color: r.is_dangerous ? "var(--status-critical)" : "var(--text-secondary)" }}>
            {r.sensor_type}: <strong>{formatPpm(r.gas_ppm)}</strong>
          </span>
        ))}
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
