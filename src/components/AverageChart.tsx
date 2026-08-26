"use client";

import { useMemo, useState } from "react";
import type { Sample } from "@/lib/samples";
import { formatPpm, formatTime } from "@/lib/format";

const WIDTH = 800;
const HEIGHT = 300;
const PAD = { top: 24, right: 16, bottom: 28, left: 44 };

// El sensor entrega un valor ya normalizado entre 0 y 100, así que el eje Y
// siempre usa esa misma escala fija (no depende de los datos ni del umbral).
const Y_MAX = 100;
const Y_TICKS = [0, 25, 50, 75, 100];

// Nombre corto para anotar qué sensor superó el umbral en un punto peligroso.
function dangerLabel(sample: Sample) {
  return sample.dangerousReadings
    .map((r) => `${r.sensor_type}: ${formatPpm(r.gas_ppm)}`)
    .join(" · ");
}

export function AverageChart({
  samples,
  threshold,
}: {
  samples: Sample[];
  threshold: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  const plotW = WIDTH - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;

  const points = useMemo(() => {
    if (samples.length === 0) return [] as { x: number; y: number; s: Sample }[];
    const n = samples.length;
    return samples.map((s, i) => {
      const x = n === 1 ? plotW / 2 : (i / (n - 1)) * plotW;
      const y = plotH - (Math.min(s.average, Y_MAX) / Y_MAX) * plotH;
      return { x, y, s };
    });
  }, [samples, plotW, plotH]);

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${plotH} L ${points[0].x.toFixed(1)} ${plotH} Z`
      : "";

  const thresholdY = plotH - (Math.min(threshold, Y_MAX) / Y_MAX) * plotH;

  function handlePointerMove(e: React.PointerEvent<SVGRectElement>) {
    if (points.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const fx = (e.clientX - rect.left) / rect.width;
    const targetX = fx * plotW;
    let nearest = 0;
    let best = Infinity;
    points.forEach((p, i) => {
      const d = Math.abs(p.x - targetX);
      if (d < best) {
        best = d;
        nearest = i;
      }
    });
    setHoverIdx(nearest);
  }

  const hovered = hoverIdx !== null ? points[hoverIdx] : null;
  const xLabelStep = Math.max(1, Math.ceil(points.length / 6));
  const last = points.length > 0 ? points[points.length - 1] : null;

  return (
    <div className="rounded-xl border p-4 sm:p-6" style={cardStyle}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
          Promedio de los 3 sensores
        </h2>
        <button
          onClick={() => setShowTable((s) => !s)}
          className="text-xs underline underline-offset-2"
          style={{ color: "var(--text-secondary)" }}
        >
          {showTable ? "Ver gráfica" : "Ver tabla"}
        </button>
      </div>

      {samples.length === 0 ? (
        <p className="py-12 text-center text-sm" style={{ color: "var(--text-muted)" }}>
          Aún no hay suficientes datos para graficar.
        </p>
      ) : showTable ? (
        <SamplesTable samples={samples} />
      ) : (
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full"
          role="img"
          aria-label="Gráfica del promedio de los 3 sensores (0-100) a lo largo del tiempo"
        >
          <g transform={`translate(${PAD.left},${PAD.top})`}>
            {Y_TICKS.map((t) => {
              const y = plotH - (t / Y_MAX) * plotH;
              return (
                <g key={t}>
                  <line x1={0} x2={plotW} y1={y} y2={y} stroke="var(--gridline)" strokeWidth={1} />
                  <text
                    x={-8}
                    y={y}
                    textAnchor="end"
                    dominantBaseline="middle"
                    fontSize={11}
                    fill="var(--text-muted)"
                  >
                    {t.toLocaleString("es-CO")}
                  </text>
                </g>
              );
            })}

            <line
              x1={0}
              x2={plotW}
              y1={thresholdY}
              y2={thresholdY}
              stroke="var(--status-critical)"
              strokeWidth={1.5}
              strokeDasharray="4 4"
            />
            <text x={plotW} y={thresholdY - 6} textAnchor="end" fontSize={11} fill="var(--status-critical)">
              Umbral de peligro ({formatPpm(threshold)} / 100)
            </text>

            <path d={areaPath} fill="var(--series-1)" opacity={0.1} stroke="none" />
            <path
              d={linePath}
              fill="none"
              stroke="var(--series-1)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />

            {/* marca cada punto peligroso con el/los sensores que lo causaron */}
            {points
              .filter((p) => p.s.isDangerous)
              .map((p) => (
                <g key={p.s.cycle}>
                  <circle cx={p.x} cy={p.y} r={4} fill="var(--status-critical)" />
                  <text
                    x={p.x}
                    y={p.y - 10}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={600}
                    fill="var(--status-critical)"
                  >
                    {dangerLabel(p.s)}
                  </text>
                </g>
              ))}

            {last && (
              <g>
                <circle
                  cx={last.x}
                  cy={last.y}
                  r={5}
                  fill={last.s.isDangerous ? "var(--status-critical)" : "var(--series-1)"}
                  stroke="var(--surface-1)"
                  strokeWidth={2}
                />
                {!last.s.isDangerous && (
                  <text
                    x={last.x - 6}
                    y={last.y - 10}
                    textAnchor="end"
                    fontSize={12}
                    fontWeight={600}
                    fill="var(--text-primary)"
                  >
                    {formatPpm(last.s.average)}
                  </text>
                )}
              </g>
            )}

            {points
              .filter((_, i) => i % xLabelStep === 0)
              .map((p) => (
                <text key={p.s.cycle} x={p.x} y={plotH + 18} textAnchor="middle" fontSize={10} fill="var(--text-muted)">
                  {formatTime(p.s.created_at)}
                </text>
              ))}

            {hovered && (
              <g>
                <line x1={hovered.x} x2={hovered.x} y1={0} y2={plotH} stroke="var(--axis)" strokeWidth={1} />
                <circle cx={hovered.x} cy={hovered.y} r={4} fill="var(--series-1)" stroke="var(--surface-1)" strokeWidth={2} />
              </g>
            )}

            <rect
              x={0}
              y={0}
              width={plotW}
              height={plotH}
              fill="transparent"
              onPointerMove={handlePointerMove}
              onPointerLeave={() => setHoverIdx(null)}
            />
          </g>
        </svg>
      )}

      {hovered && !showTable && (
        <div
          className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-sm"
          style={{ borderColor: "var(--border-hairline)", background: "var(--surface-1)" }}
        >
          <span className="inline-block h-0.5 w-4 rounded" style={{ background: "var(--series-1)" }} aria-hidden />
          <span style={{ color: "var(--text-secondary)" }}>{formatTime(hovered.s.created_at)}</span>
          <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
            promedio {formatPpm(hovered.s.average)} / 100
          </span>
          {hovered.s.isDangerous && (
            <span style={{ color: "var(--status-critical)" }}>· {dangerLabel(hovered.s)}</span>
          )}
        </div>
      )}
    </div>
  );
}

function SamplesTable({ samples }: { samples: Sample[] }) {
  const rows = [...samples].reverse();
  return (
    <div className="max-h-80 overflow-auto">
      <table className="w-full text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
        <thead>
          <tr style={{ color: "var(--text-muted)" }} className="text-left">
            <th className="py-1 pr-4 font-medium">Hora</th>
            <th className="py-1 pr-4 font-medium">Promedio</th>
            <th className="py-1 pr-4 font-medium">Estado</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.cycle} style={{ borderTop: "1px solid var(--gridline)" }}>
              <td className="py-1 pr-4" style={{ color: "var(--text-secondary)" }}>
                {formatTime(s.created_at)}
              </td>
              <td className="py-1 pr-4" style={{ color: "var(--text-primary)" }}>
                {formatPpm(s.average)}
              </td>
              <td
                className="py-1 pr-4"
                style={{ color: s.isDangerous ? "var(--status-critical)" : "var(--status-good)" }}
              >
                {s.isDangerous ? `Peligro (${dangerLabel(s)})` : "Seguro"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const cardStyle = {
  background: "var(--surface-1)",
  borderColor: "var(--border-hairline)",
};
