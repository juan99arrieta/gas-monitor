"use client";

import { useMemo, useState } from "react";
import type { Sample } from "@/lib/samples";
import { buildDigitalColorMap } from "@/lib/samples";
import { formatPpm, formatTime } from "@/lib/format";

const WIDTH = 800;
const MAIN_HEIGHT = 260;
const STRIP_HEIGHT = 22;
const STRIP_GAP = 6;
const PAD = { top: 24, right: 16, bottom: 28, left: 44 };

const Y_MAX = 100;
const Y_TICKS = [0, 25, 50, 75, 100];

type AnalogPoint = { x: number; y: number; value: number; dangerous: boolean } | null;
type DigitalCell = { x: number; state: "safe" | "danger" | "none" };

export function GasChart({
  samples,
  threshold,
}: {
  samples: Sample[];
  threshold: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  const digitalColors = useMemo(() => buildDigitalColorMap(samples), [samples]);
  const digitalTypes = useMemo(() => Array.from(digitalColors.keys()), [digitalColors]);
  const analogLabel = useMemo(
    () => samples.find((s) => s.analog)?.analog?.sensor_type ?? "Analógico",
    [samples]
  );

  const n = samples.length;
  const plotW = WIDTH - PAD.left - PAD.right;
  const plotH = MAIN_HEIGHT - PAD.top - PAD.bottom;
  const stripsHeight = digitalTypes.length * (STRIP_HEIGHT + STRIP_GAP);
  const HEIGHT = MAIN_HEIGHT + stripsHeight;

  const xOf = (i: number) => (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);

  const analogPoints = useMemo<AnalogPoint[]>(() => {
    return samples.map((s, i) => {
      if (!s.analog) return null;
      const y = plotH - (Math.min(s.analog.gas_ppm, Y_MAX) / Y_MAX) * plotH;
      return { x: xOf(i), y, value: s.analog.gas_ppm, dangerous: s.analog.is_dangerous };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [samples, plotW, plotH, n]);

  const digitalStrips = useMemo(() => {
    return digitalTypes.map((sensorType) => {
      const cells: DigitalCell[] = samples.map((s, i) => {
        const reading = s.digitals.find((r) => r.sensor_type === sensorType);
        if (!reading) return { x: xOf(i), state: "none" as const };
        return { x: xOf(i), state: reading.is_dangerous ? ("danger" as const) : ("safe" as const) };
      });
      return { sensorType, color: digitalColors.get(sensorType)!, cells };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digitalTypes, samples, digitalColors, plotW, n]);

  function pathFor(points: AnalogPoint[]) {
    let d = "";
    let drawing = false;
    for (const p of points) {
      if (!p) {
        drawing = false;
        continue;
      }
      d += `${drawing ? "L" : "M"} ${p.x.toFixed(1)} ${p.y.toFixed(1)} `;
      drawing = true;
    }
    return d.trim();
  }

  function handlePointerMove(e: React.PointerEvent<SVGRectElement>) {
    if (n === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const fx = (e.clientX - rect.left) / rect.width;
    const targetX = fx * plotW;
    let nearest = 0;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(xOf(i) - targetX);
      if (d < best) {
        best = d;
        nearest = i;
      }
    }
    setHoverIdx(nearest);
  }

  const thresholdY = plotH - (Math.min(threshold, Y_MAX) / Y_MAX) * plotH;
  const xLabelStep = Math.max(1, Math.ceil(n / 6));
  const lastAnalog = [...analogPoints].reverse().find((p) => p !== null) ?? null;
  const hoveredSample = hoverIdx !== null ? samples[hoverIdx] : null;
  const cellWidth = n > 1 ? Math.max(3, plotW / n - 1) : plotW;

  const stateColor = (state: DigitalCell["state"]) => {
    if (state === "safe") return "var(--status-good)";
    if (state === "danger") return "var(--status-critical)";
    return "var(--gridline)";
  };

  return (
    <div className="rounded-xl border p-4 sm:p-6" style={cardStyle}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
          Concentración de gas en el tiempo
        </h2>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-xs" style={{ color: "var(--text-secondary)" }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: "var(--series-1)" }} aria-hidden />
            {analogLabel}
          </span>
          {digitalTypes.map((t) => (
            <span key={t} className="flex items-center gap-1.5 text-xs" style={{ color: "var(--text-secondary)" }}>
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: digitalColors.get(t) }} aria-hidden />
              {t}
            </span>
          ))}
          <button
            onClick={() => setShowTable((s) => !s)}
            className="text-xs underline underline-offset-2"
            style={{ color: "var(--text-secondary)" }}
          >
            {showTable ? "Ver gráfica" : "Ver tabla"}
          </button>
        </div>
      </div>

      {samples.length === 0 ? (
        <p className="py-12 text-center text-sm" style={{ color: "var(--text-muted)" }}>
          Aún no hay suficientes datos para graficar.
        </p>
      ) : showTable ? (
        <SamplesTable samples={samples} digitalTypes={digitalTypes} colorMap={digitalColors} analogLabel={analogLabel} />
      ) : (
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full"
          role="img"
          aria-label="Gráfica de la señal analógica y el estado de los sensores digitales en el tiempo"
        >
          <g transform={`translate(${PAD.left},${PAD.top})`}>
            {Y_TICKS.map((t) => {
              const y = plotH - (t / Y_MAX) * plotH;
              return (
                <g key={t}>
                  <line x1={0} x2={plotW} y1={y} y2={y} stroke="var(--gridline)" strokeWidth={1} />
                  <text x={-8} y={y} textAnchor="end" dominantBaseline="middle" fontSize={11} fill="var(--text-muted)">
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

            <path
              d={pathFor(analogPoints)}
              fill="none"
              stroke="var(--series-1)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />

            {lastAnalog && (
              <g>
                <circle
                  cx={lastAnalog.x}
                  cy={lastAnalog.y}
                  r={5}
                  fill={lastAnalog.dangerous ? "var(--status-critical)" : "var(--series-1)"}
                  stroke="var(--surface-1)"
                  strokeWidth={2}
                />
                <text x={lastAnalog.x - 6} y={lastAnalog.y - 10} textAnchor="end" fontSize={12} fontWeight={600} fill="var(--text-primary)">
                  {formatPpm(lastAnalog.value)}
                </text>
              </g>
            )}

            {Array.from({ length: n })
              .map((_, i) => i)
              .filter((i) => i % xLabelStep === 0)
              .map((i) => (
                <text key={i} x={xOf(i)} y={plotH + 18} textAnchor="middle" fontSize={10} fill="var(--text-muted)">
                  {formatTime(samples[i].created_at)}
                </text>
              ))}

            {hoverIdx !== null && (
              <line
                x1={xOf(hoverIdx)}
                x2={xOf(hoverIdx)}
                y1={0}
                y2={plotH + stripsHeight}
                stroke="var(--axis)"
                strokeWidth={1}
              />
            )}

            {/* franjas de estado de los sensores digitales */}
            {digitalStrips.map((strip, stripIdx) => {
              const stripY = plotH + STRIP_GAP + stripIdx * (STRIP_HEIGHT + STRIP_GAP);
              return (
                <g key={strip.sensorType}>
                  <text x={-8} y={stripY + STRIP_HEIGHT / 2} textAnchor="end" dominantBaseline="middle" fontSize={9} fill="var(--text-muted)">
                    {strip.sensorType}
                  </text>
                  {strip.cells.map((cell, i) => (
                    <rect
                      key={i}
                      x={cell.x - cellWidth / 2}
                      y={stripY}
                      width={cellWidth}
                      height={STRIP_HEIGHT}
                      rx={2}
                      fill={stateColor(cell.state)}
                      opacity={cell.state === "none" ? 0.4 : 0.85}
                    />
                  ))}
                </g>
              );
            })}

            <rect
              x={0}
              y={0}
              width={plotW}
              height={plotH + stripsHeight}
              fill="transparent"
              onPointerMove={handlePointerMove}
              onPointerLeave={() => setHoverIdx(null)}
            />
          </g>
        </svg>
      )}

      {hoveredSample && !showTable && (
        <div
          className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-sm"
          style={{ borderColor: "var(--border-hairline)", background: "var(--surface-1)" }}
        >
          <span style={{ color: "var(--text-secondary)" }}>{formatTime(hoveredSample.created_at)}</span>
          <span
            className="flex items-center gap-1.5 font-semibold"
            style={{ color: hoveredSample.analog?.is_dangerous ? "var(--status-critical)" : "var(--text-primary)" }}
          >
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: "var(--series-1)" }} aria-hidden />
            {analogLabel}: {hoveredSample.analog ? formatPpm(hoveredSample.analog.gas_ppm) : "sin datos"}
          </span>
          {digitalTypes.map((sensorType) => {
            const r = hoveredSample.digitals.find((x) => x.sensor_type === sensorType);
            return (
              <span
                key={sensorType}
                className="flex items-center gap-1.5 font-semibold"
                style={{ color: r?.is_dangerous ? "var(--status-critical)" : "var(--text-primary)" }}
              >
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: digitalColors.get(sensorType) }} aria-hidden />
                {sensorType}: {r ? (r.is_dangerous ? "Peligro" : "Seguro") : "sin datos"}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SamplesTable({
  samples,
  digitalTypes,
  colorMap,
  analogLabel,
}: {
  samples: Sample[];
  digitalTypes: string[];
  colorMap: Map<string, string>;
  analogLabel: string;
}) {
  const rows = [...samples].reverse();
  return (
    <div className="max-h-80 overflow-auto">
      <table className="w-full text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
        <thead>
          <tr style={{ color: "var(--text-muted)" }} className="text-left">
            <th className="py-1 pr-4 font-medium">Hora</th>
            <th className="py-1 pr-4 font-medium">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: "var(--series-1)" }} aria-hidden />
                {analogLabel}
              </span>
            </th>
            {digitalTypes.map((sensorType) => (
              <th key={sensorType} className="py-1 pr-4 font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: colorMap.get(sensorType) }} aria-hidden />
                  {sensorType}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.cycle} style={{ borderTop: "1px solid var(--gridline)" }}>
              <td className="py-1 pr-4" style={{ color: "var(--text-secondary)" }}>
                {formatTime(s.created_at)}
              </td>
              <td
                className="py-1 pr-4"
                style={{ color: s.analog?.is_dangerous ? "var(--status-critical)" : "var(--text-primary)" }}
              >
                {s.analog ? formatPpm(s.analog.gas_ppm) : "—"}
              </td>
              {digitalTypes.map((sensorType) => {
                const r = s.digitals.find((x) => x.sensor_type === sensorType);
                return (
                  <td
                    key={sensorType}
                    className="py-1 pr-4"
                    style={{ color: r?.is_dangerous ? "var(--status-critical)" : "var(--text-primary)" }}
                  >
                    {r ? (r.is_dangerous ? "Peligro" : "Seguro") : "—"}
                  </td>
                );
              })}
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
