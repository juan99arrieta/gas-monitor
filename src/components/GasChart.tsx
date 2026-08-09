"use client";

import { useMemo, useRef, useState } from "react";
import type { Reading } from "@/lib/supabase";
import { formatPpm, formatTime } from "@/lib/format";

const WIDTH = 800;
const HEIGHT = 300;
const PAD = { top: 24, right: 16, bottom: 28, left: 44 };

function niceMax(max: number) {
  if (max <= 0) return 10;
  const magnitude = Math.pow(10, Math.floor(Math.log10(max)));
  const normalized = max / magnitude;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * magnitude;
}

export function GasChart({
  readings,
  threshold,
}: {
  readings: Reading[];
  threshold: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [showTable, setShowTable] = useState(false);

  const plotW = WIDTH - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;

  const { points, yMax, yTicks } = useMemo(() => {
    if (readings.length === 0) {
      return { points: [] as { x: number; y: number; r: Reading }[], yMax: 10, yTicks: [0, 5, 10] };
    }
    const maxVal = Math.max(threshold, ...readings.map((r) => r.gas_ppm));
    const yMax = niceMax(maxVal * 1.1);
    const n = readings.length;
    const pts = readings.map((r, i) => {
      const x = n === 1 ? plotW / 2 : (i / (n - 1)) * plotW;
      const y = plotH - (Math.min(r.gas_ppm, yMax) / yMax) * plotH;
      return { x, y, r };
    });
    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(yMax * f));
    return { points: pts, yMax, yTicks };
  }, [readings, threshold, plotW, plotH]);

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${plotH} L ${points[0].x.toFixed(1)} ${plotH} Z`
      : "";

  const thresholdY = plotH - (Math.min(threshold, yMax) / yMax) * plotH;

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
  // Show at most ~6 x-axis time labels so they don't collide.
  const xLabelStep = Math.max(1, Math.ceil(points.length / 6));

  return (
    <div className="rounded-xl border p-4 sm:p-6" style={cardStyle}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
          Concentración de gas en el tiempo
        </h2>
        <button
          onClick={() => setShowTable((s) => !s)}
          className="text-xs underline underline-offset-2"
          style={{ color: "var(--text-secondary)" }}
        >
          {showTable ? "Ver gráfica" : "Ver tabla"}
        </button>
      </div>

      {readings.length === 0 ? (
        <p className="py-12 text-center text-sm" style={{ color: "var(--text-muted)" }}>
          Aún no hay suficientes datos para graficar.
        </p>
      ) : showTable ? (
        <ReadingsTable readings={readings} />
      ) : (
        <svg
          ref={svgRef}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full"
          role="img"
          aria-label="Gráfica de concentración de gas en partes por millón a lo largo del tiempo"
        >
          <g transform={`translate(${PAD.left},${PAD.top})`}>
            {/* gridlines */}
            {yTicks.map((t) => {
              const y = plotH - (t / yMax) * plotH;
              return (
                <g key={t}>
                  <line
                    x1={0}
                    x2={plotW}
                    y1={y}
                    y2={y}
                    stroke="var(--gridline)"
                    strokeWidth={1}
                  />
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

            {/* threshold reference line */}
            <line
              x1={0}
              x2={plotW}
              y1={thresholdY}
              y2={thresholdY}
              stroke="var(--status-critical)"
              strokeWidth={1.5}
              strokeDasharray="4 4"
            />
            <text
              x={plotW}
              y={thresholdY - 6}
              textAnchor="end"
              fontSize={11}
              fill="var(--status-critical)"
            >
              Umbral de peligro ({formatPpm(threshold)} ppm)
            </text>

            {/* area + line */}
            <path d={areaPath} fill="var(--series-1)" opacity={0.1} stroke="none" />
            <path
              d={linePath}
              fill="none"
              stroke="var(--series-1)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />

            {/* end marker + direct label */}
            {points.length > 0 && (
              <g>
                <circle
                  cx={points[points.length - 1].x}
                  cy={points[points.length - 1].y}
                  r={5}
                  fill="var(--series-1)"
                  stroke="var(--surface-1)"
                  strokeWidth={2}
                />
                <text
                  x={points[points.length - 1].x - 6}
                  y={points[points.length - 1].y - 10}
                  textAnchor="end"
                  fontSize={12}
                  fontWeight={600}
                  fill="var(--text-primary)"
                >
                  {formatPpm(points[points.length - 1].r.gas_ppm)}
                </text>
              </g>
            )}

            {/* x-axis time labels */}
            {points
              .filter((_, i) => i % xLabelStep === 0)
              .map((p) => (
                <text
                  key={p.r.id}
                  x={p.x}
                  y={plotH + 18}
                  textAnchor="middle"
                  fontSize={10}
                  fill="var(--text-muted)"
                >
                  {formatTime(p.r.created_at)}
                </text>
              ))}

            {/* crosshair + tooltip */}
            {hovered && (
              <g>
                <line
                  x1={hovered.x}
                  x2={hovered.x}
                  y1={0}
                  y2={plotH}
                  stroke="var(--axis)"
                  strokeWidth={1}
                />
                <circle
                  cx={hovered.x}
                  cy={hovered.y}
                  r={4}
                  fill="var(--series-1)"
                  stroke="var(--surface-1)"
                  strokeWidth={2}
                />
              </g>
            )}

            {/* hover hit area */}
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
          className="mt-2 flex items-center gap-3 rounded-lg border px-3 py-2 text-sm"
          style={{ borderColor: "var(--border-hairline)", background: "var(--surface-1)" }}
        >
          <span
            className="inline-block h-0.5 w-4 rounded"
            style={{ background: "var(--series-1)" }}
            aria-hidden
          />
          <span style={{ color: "var(--text-secondary)" }}>
            {formatTime(hovered.r.created_at)}
          </span>
          <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
            {formatPpm(hovered.r.gas_ppm)} ppm
          </span>
          {hovered.r.is_dangerous && (
            <span style={{ color: "var(--status-critical)" }}>· peligroso</span>
          )}
        </div>
      )}
    </div>
  );
}

function ReadingsTable({ readings }: { readings: Reading[] }) {
  const rows = [...readings].reverse();
  return (
    <div className="max-h-80 overflow-auto">
      <table className="w-full text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
        <thead>
          <tr style={{ color: "var(--text-muted)" }} className="text-left">
            <th className="py-1 pr-4 font-medium">Hora</th>
            <th className="py-1 pr-4 font-medium">ppm</th>
            <th className="py-1 pr-4 font-medium">Estado</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} style={{ borderTop: "1px solid var(--gridline)" }}>
              <td className="py-1 pr-4" style={{ color: "var(--text-secondary)" }}>
                {formatTime(r.created_at)}
              </td>
              <td className="py-1 pr-4" style={{ color: "var(--text-primary)" }}>
                {formatPpm(r.gas_ppm)}
              </td>
              <td
                className="py-1 pr-4"
                style={{
                  color: r.is_dangerous ? "var(--status-critical)" : "var(--status-good)",
                }}
              >
                {r.is_dangerous ? "Peligro" : "Seguro"}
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
