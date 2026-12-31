"use client";

import { useState, type ReactNode } from "react";

// Small SVG charts of the trends tab: no chart library in this project. One y-axis per chart,
// colours assigned in a fixed order from a palette checked for colour-blind readers, a hover
// readout per month, and a table of the same numbers under every chart (colour is never the
// only way to read a series).

// Fixed categorical order: a series keeps its slot whatever the others are.
export const SERIES_COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600"] as const;

const WIDTH = 640;
const HEIGHT = 200;
const PAD = { top: 12, right: 12, bottom: 22, left: 44 };
const PLOT_W = WIDTH - PAD.left - PAD.right;
const PLOT_H = HEIGHT - PAD.top - PAD.bottom;
const GRID = "#e2e8f0";
const AXIS_TEXT = "#64748b";

export interface ChartSeries {
  key: string;
  name: string;
  values: number[];
}

// A round upper bound just above the data: 1, 2 or 5 times a power of ten.
export function niceMax(max: number): number {
  if (max <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 5, 10].find((s) => s * power >= max)!;
  return step * power;
}

interface FrameProps {
  months: string[];
  max: number;
  monthLabel: (month: string) => string;
  formatValue: (value: number) => string;
  hovered: number | null;
  onHover: (index: number | null) => void;
  ariaLabel: string;
  children: ReactNode;
}

const columnWidth = (count: number) => PLOT_W / Math.max(count, 1);
const columnCenter = (index: number, count: number) => PAD.left + columnWidth(count) * (index + 0.5);
const yOf = (value: number, max: number) => PAD.top + PLOT_H - (value / max) * PLOT_H;

// Grid, axes and one invisible hover column per month (wider than any mark).
function Frame({ months, max, monthLabel, formatValue, hovered, onHover, ariaLabel, children }: FrameProps) {
  const labelEvery = Math.ceil(months.length / 8);
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-auto w-full" role="img" aria-label={ariaLabel} onMouseLeave={() => onHover(null)}>
      {[0, 0.5, 1].map((share) => (
        <g key={share}>
          <line x1={PAD.left} x2={WIDTH - PAD.right} y1={yOf(max * share, max)} y2={yOf(max * share, max)} stroke={GRID} strokeWidth={1} />
          <text x={PAD.left - 6} y={yOf(max * share, max) + 3} textAnchor="end" fontSize={10} fill={AXIS_TEXT}>
            {formatValue(max * share)}
          </text>
        </g>
      ))}
      {months.map((month, i) =>
        i % labelEvery === 0 ? (
          <text key={month} x={columnCenter(i, months.length)} y={HEIGHT - 6} textAnchor="middle" fontSize={10} fill={AXIS_TEXT}>
            {monthLabel(month)}
          </text>
        ) : null
      )}
      {hovered !== null && (
        <line x1={columnCenter(hovered, months.length)} x2={columnCenter(hovered, months.length)} y1={PAD.top} y2={PAD.top + PLOT_H} stroke="#94a3b8" strokeWidth={1} />
      )}
      {children}
      {months.map((month, i) => (
        <rect key={month} x={PAD.left + columnWidth(months.length) * i} y={PAD.top} width={columnWidth(months.length)} height={PLOT_H} fill="transparent" onMouseEnter={() => onHover(i)} />
      ))}
    </svg>
  );
}

interface ChartProps {
  months: string[];
  series: ChartSeries[];
  monthLabel: (month: string) => string;
  formatValue: (value: number) => string;
  ariaLabel: string;
  emptyLabel: string;
  tableLabel: string;
  monthHeader: string;
}

function Legend({ series, values, formatValue }: { series: ChartSeries[]; values: number[] | null; formatValue: (value: number) => string }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-700">
      {series.map((s, i) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: SERIES_COLORS[i] }} aria-hidden />
          {s.name}
          {values && <span className="font-semibold tabular-nums text-slate-900">{formatValue(values[i])}</span>}
        </li>
      ))}
    </ul>
  );
}

function ValuesTable({ months, series, monthLabel, formatValue, tableLabel, monthHeader }: Pick<ChartProps, "months" | "series" | "monthLabel" | "formatValue" | "tableLabel" | "monthHeader">) {
  return (
    <details className="text-[11px] text-slate-600">
      <summary className="cursor-pointer select-none text-slate-500 hover:text-slate-700">{tableLabel}</summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full border-collapse tabular-nums">
          <thead>
            <tr className="border-b border-slate-200 text-left text-[10px] uppercase text-slate-500">
              <th className="py-1 pr-3 font-semibold">{monthHeader}</th>
              {series.map((s) => (
                <th key={s.key} className="py-1 pr-3 text-right font-semibold">{s.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {months.map((month, i) => (
              <tr key={month} className="border-b border-slate-100">
                <td className="py-1 pr-3">{monthLabel(month)}</td>
                {series.map((s) => (
                  <td key={s.key} className="py-1 pr-3 text-right">{formatValue(s.values[i])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function ChartShell(props: ChartProps & { max: number; children: (hovered: number | null) => ReactNode }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const { months, series } = props;
  if (series.length === 0 || series.every((s) => s.values.every((v) => v === 0))) {
    return <p className="py-6 text-center text-xs text-slate-400">{props.emptyLabel}</p>;
  }
  return (
    <div className="space-y-2">
      <div className="flex min-h-5 flex-wrap items-center justify-between gap-2">
        <Legend series={series} values={hovered === null ? null : series.map((s) => s.values[hovered])} formatValue={props.formatValue} />
        <span className="text-[11px] font-medium text-slate-500">{hovered === null ? "" : props.monthLabel(months[hovered])}</span>
      </div>
      <Frame months={months} max={props.max} monthLabel={props.monthLabel} formatValue={props.formatValue} hovered={hovered} onHover={setHovered} ariaLabel={props.ariaLabel}>
        {props.children(hovered)}
      </Frame>
      <ValuesTable {...props} />
    </div>
  );
}

// Change over time of up to four series sharing one unit.
export function LineChart(props: ChartProps) {
  const series = props.series.slice(0, SERIES_COLORS.length);
  const { months } = props;
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  return (
    <ChartShell {...props} series={series} max={max}>
      {(hovered) =>
        series.map((s, i) => (
          <g key={s.key}>
            <polyline
              fill="none"
              stroke={SERIES_COLORS[i]}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={s.values.map((v, m) => `${columnCenter(m, months.length)},${yOf(v, max)}`).join(" ")}
            />
            {/* A single month has no line to draw: the marker is then the only mark. */}
            {(months.length === 1 || hovered !== null) && (
              <circle cx={columnCenter(hovered ?? 0, months.length)} cy={yOf(s.values[hovered ?? 0], max)} r={4} fill={SERIES_COLORS[i]} stroke="#ffffff" strokeWidth={2} />
            )}
          </g>
        ))
      }
    </ChartShell>
  );
}

// Parts of a whole per month: the segments of a bar add up to the month's total.
export function StackedBarChart(props: ChartProps) {
  const series = props.series.slice(0, SERIES_COLORS.length);
  const { months } = props;
  const totals = months.map((_, m) => series.reduce((sum, s) => sum + Math.max(0, s.values[m]), 0));
  const max = niceMax(Math.max(0, ...totals));
  const barWidth = Math.min(28, columnWidth(months.length) * 0.6);
  return (
    <ChartShell {...props} series={series} max={max}>
      {(hovered) =>
        months.map((month, m) => {
          let base = 0;
          return (
            <g key={month} opacity={hovered === null || hovered === m ? 1 : 0.55}>
              {series.map((s, i) => {
                const value = Math.max(0, s.values[m]);
                const top = yOf(base + value, max);
                const height = yOf(base, max) - top;
                base += value;
                // A 2px gap of surface between segments; a segment too thin for it is not drawn.
                return height > 2 ? <rect key={s.key} x={columnCenter(m, months.length) - barWidth / 2} y={top + 1} width={barWidth} height={height - 2} rx={2} fill={SERIES_COLORS[i]} /> : null;
              })}
            </g>
          );
        })
      }
    </ChartShell>
  );
}

// One small line per row of a ranking: each has its own scale, so only its shape is read.
export function Sparkline({ values, title }: { values: number[]; title: string }) {
  const width = 120;
  const height = 24;
  const max = Math.max(1, ...values);
  const x = (i: number) => (values.length === 1 ? width / 2 : 2 + (i * (width - 4)) / (values.length - 1));
  const y = (v: number) => height - 3 - (Math.max(0, v) / max) * (height - 6);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-6 w-28" role="img" aria-label={title}>
      <title>{title}</title>
      <polyline fill="none" stroke={SERIES_COLORS[0]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r={2.5} fill={SERIES_COLORS[0]} />
    </svg>
  );
}
