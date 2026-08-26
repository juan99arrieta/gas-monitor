"use client";

import { useMemo, useState } from "react";
import type { Sample } from "@/lib/samples";
import { buildSensorColorMap } from "@/lib/samples";
import { formatPpm, formatTime } from "@/lib/format";

const WIDTH = 800;
const HEIGHT = 300;
const PAD = { top: 24, right: 16, bottom: 28, left: 44 };

const Y_MAX = 100;
const Y_TICKS = [0, 25, 50, 75, 100];

type SeriesPoint = { x: number; y: number; value: number; dangerous: boolean } | null;

export function SensorsChart({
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

  const colorMap = useMemo(() => buildSensorColorMap(samples), [samples]);
  const sensorTypes = useMemo(() => Array.from(colorMap.keys()), [colorMap]);

  const n = samples.length;
  const xOf = (i: number) => (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);

  const series = useMemo(() => {
    return sensorTypes.map((sensorType) => {
      const points: SeriesPoint[] = samples.map((s, i) => {
        const reading = s.readings.find((r) => r.sensor_type === sensorType);
        if (!reading) return null;
        const y = plotH - (Math.min(reading.gas_ppm, Y_MAX) / Y_MAX) * plotH;
        const x = n === 1 ? plotW / 2 : (i / (n - 1)) * plotW;
        return { x, y, value: reading.gas_ppm, dangerous: reading.is_dangerous };
      });
      return { sensorType, color: colorMap.get(sensorType)!, points };
    });
  }, [sensorTypes, samples, colorMap, plotW, plotH, n]);

  // Construye el path permitiendo "huecos" cuando a un sensor le falta una
  // lectura en algún ciclo (por ejemplo si un POST individual falló).
  function pathFor(points: SeriesPoint[]) {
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
  const hoveredSample = hoverIdx !== null ? samples[hoverIdx] : null;

  return (
    <div className="rounded-xl border p-4 sm:p-6" style={cardStyle}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
          Lectura de cada sensor
        </h2>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-3">
            {series.map((s) => (
              <span key={s.sensorType} className="flex items-center gap-1.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} aria-hidden />
                {s.sensorType}
              </span>
            ))}
          </div>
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
        <SamplesTable samples={samples} sensorTypes={sensorTypes} colorMap={colorMap} />
      ) : (
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full"
          role="img"
          aria-label="Gráfica de las lecturas de los 3 sensores (0-100) a lo largo del tiempo"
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

            {series.map((s) => (
              <path
                key={s.sensorType}
                d={pathFor(s.points)}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}

            {series.map((s) => {
              const last = [...s.points].reverse().find((p) => p !== null);
              if (!last) return null;
              return (
                <circle
                  key={s.sensorType}
                  cx={last.x}
                  cy={last.y}
                  r={4}
                  fill={s.color}
                  stroke="var(--surface-1)"
                  strokeWidth={2}
                />
              );
            })}

            {Array.from({ length: n })
              .map((_, i) => i)
              .filter((i) => i % xLabelStep === 0)
              .map((i) => (
                <text key={i} x={xOf(i)} y={plotH + 18} textAnchor="middle" fontSize={10} fill="var(--text-muted)">
                  {formatTime(samples[i].created_at)}
                </text>
              ))}

            {hoverIdx !== null && (
              <line x1={xOf(hoverIdx)} x2={xOf(hoverIdx)} y1={0} y2={plotH} stroke="var(--axis)" strokeWidth={1} />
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

      {hoveredSample && !showTable && (
        <div
          className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-sm"
          style={{ borderColor: "var(--border-hairline)", background: "var(--surface-1)" }}
        >
          <span style={{ color: "var(--text-secondary)" }}>{formatTime(hoveredSample.created_at)}</span>
          {sensorTypes.map((sensorType) => {
            const r = hoveredSample.readings.find((x) => x.sensor_type === sensorType);
            return (
              <span key={sensorType} className="flex items-center gap-1.5 font-semibold" style={{ color: r?.is_dangerous ? "var(--status-critical)" : "var(--text-primary)" }}>
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: colorMap.get(sensorType) }} aria-hidden />
                {sensorType}: {r ? formatPpm(r.gas_ppm) : "—"}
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
  sensorTypes,
  colorMap,
}: {
  samples: Sample[];
  sensorTypes: string[];
  colorMap: Map<string, string>;
}) {
  const rows = [...samples].reverse();
  return (
    <div className="max-h-80 overflow-auto">
      <table className="w-full text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
        <thead>
          <tr style={{ color: "var(--text-muted)" }} className="text-left">
            <th className="py-1 pr-4 font-medium">Hora</th>
            {sensorTypes.map((sensorType) => (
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
              {sensorTypes.map((sensorType) => {
                const r = s.readings.find((x) => x.sensor_type === sensorType);
                return (
                  <td
                    key={sensorType}
                    className="py-1 pr-4"
                    style={{ color: r?.is_dangerous ? "var(--status-critical)" : "var(--text-primary)" }}
                  >
                    {r ? formatPpm(r.gas_ppm) : "—"}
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
