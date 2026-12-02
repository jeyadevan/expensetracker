"use client";

/**
 * Chart wrappers. Colors come from the validated categorical palette in
 * globals.css (--series-N, fixed order, never cycled). Every chart has a hover
 * tooltip and a "Table" toggle (relief for the light-mode contrast WARN).
 */
import { useState, type ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatINR, formatINRCompact } from "@/lib/money/paise";
import { formatMonth } from "@/lib/money/dates";
import { cx } from "./ui";

export const SERIES = Array.from({ length: 8 }, (_, k) => `var(--series-${k + 1})`);
const AXIS = { stroke: "var(--muted)", fontSize: 13, tickLine: false, axisLine: false } as const;

function TipBox({ title, rows }: { title: string; rows: Array<{ label: string; value: string; color?: string }> }) {
  return (
    <div className="rounded-[var(--r-md)] border border-line bg-surface px-3 py-2 text-[13px] shadow-[0_8px_24px_-12px_rgb(15_30_36/0.3)]">
      <p className="mb-1 font-medium text-ink">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2 text-muted">
          {r.color && <span className="inline-block h-2 w-2 rounded-full" style={{ background: r.color }} />}
          <span>{r.label}</span>
          <span className="num ml-auto pl-3 text-ink">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

type TipProps = { active?: boolean; label?: unknown; payload?: ReadonlyArray<{ name?: unknown; value?: unknown; color?: string; dataKey?: unknown; payload?: unknown }> };

export function ChartFrame({ title, table, children, legend }: { title?: ReactNode; table: { head: string[]; rows: Array<Array<ReactNode>> }; children: ReactNode; legend?: Array<{ label: string; color: string; dashed?: boolean }> }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <div>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          {title && <div className="mb-1 font-medium">{title}</div>}
          {legend && legend.length > 1 && !asTable && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
              {legend.map((l) => (
                <li key={l.label} className="flex items-center gap-1.5">
                  <span className={cx("inline-block", l.dashed && "border-t-2 border-dashed")} style={l.dashed ? { borderColor: l.color, width: 16 } : { background: l.color, height: 8, width: 8, borderRadius: 2 }} />
                  {l.label}
                </li>
              ))}
            </ul>
          )}
        </div>
        <button className="btn btn--secondary !min-h-8 shrink-0 !px-0 text-sm" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>
          {asTable ? "Chart" : "Table"}
        </button>
      </div>
      {asTable ? (
        <div className="max-h-72 overflow-auto rounded-[var(--r-md)] border border-line">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface-2 text-left text-xs text-muted">
              <tr>
                {table.head.map((h) => (
                  <th key={h} className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i} className="border-t border-line">
                  {r.map((c, j) => (
                    <td key={j} className={cx("num px-3 py-1.5", j > 0 && "text-right")}>
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </div>
  );
}

/** Single-series trend over months (one hue, 2px line, crosshair tooltip). */
export function MonthTrend({ data, title, color = SERIES[0] as string, label = "Amount" }: { data: Array<{ month: string; value: number }>; title?: string; color?: string; label?: string }) {
  return (
    <ChartFrame title={title} table={{ head: ["Month", label], rows: data.map((d) => [formatMonth(d.month), formatINR(d.value)]) }}>
      <div className="h-56">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="month" {...AXIS} tickFormatter={(m: string) => formatMonth(m).slice(0, 3)} />
            <YAxis {...AXIS} width={52} tickFormatter={(v: number) => formatINRCompact(v)} />
            <Tooltip cursor={{ stroke: "var(--muted)", strokeDasharray: "3 3" }} content={(p: TipProps) => (p.active && p.payload?.length ? <TipBox title={formatMonth(String(p.label))} rows={[{ label, value: formatINR(Number(p.payload[0]?.value ?? 0)), color }]} /> : null)} />
            <Line type="monotone" dataKey="value" stroke={color} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)", fill: color }} activeDot={{ r: 5 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

/** Stacked fund balances with each fund's own color (entity-stable), plus an optional required line. */
export function StackedBalances({ data, series, requiredKey, title }: { data: Array<Record<string, number | string>>; series: Array<{ key: string; label: string; color: string }>; requiredKey?: string; title?: string }) {
  const legend = [...series.map((s) => ({ label: s.label, color: s.color })), ...(requiredKey ? [{ label: "Required path (total)", color: "var(--ink)", dashed: true }] : [])];
  return (
    <ChartFrame
      title={title}
      legend={legend}
      table={{ head: ["Month", ...series.map((s) => s.label), ...(requiredKey ? ["Required"] : [])], rows: data.map((d) => [formatMonth(String(d.month)), ...series.map((s) => formatINR(Number(d[s.key] ?? 0))), ...(requiredKey ? [formatINR(Number(d[requiredKey] ?? 0))] : [])]) }}
    >
      <div className="h-64">
        <ResponsiveContainer>
          <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="month" {...AXIS} tickFormatter={(m: string) => formatMonth(m).slice(0, 3) + " " + m.slice(2, 4)} />
            <YAxis {...AXIS} width={56} tickFormatter={(v: number) => formatINRCompact(v)} />
            <Tooltip
              cursor={{ stroke: "var(--muted)", strokeDasharray: "3 3" }}
              content={(p: TipProps) =>
                p.active && p.payload?.length ? (
                  <TipBox title={formatMonth(String(p.label))} rows={p.payload.map((x) => ({ label: String(series.find((s) => s.key === x.dataKey)?.label ?? (x.dataKey === requiredKey ? "Required" : x.name)), value: formatINR(Number(x.value ?? 0)), color: x.color }))} />
                ) : null
              }
            />
            {series.map((s) => (
              <Area key={s.key} type="monotone" dataKey={s.key} stackId="1" stroke="var(--surface)" strokeWidth={2} fill={s.color} fillOpacity={0.85} />
            ))}
            {requiredKey && <Line type="monotone" dataKey={requiredKey} stroke="var(--ink)" strokeWidth={2} strokeDasharray="5 4" dot={false} />}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

/** Contribution waterfall (§7.2): diverging bars, up = spend rose, down = fell. Contributions sum to the total. */
export function Waterfall({ rows, total, title }: { rows: Array<{ label: string; delta: number }>; total: number; title?: string }) {
  let run = 0;
  const data = rows.map((r) => {
    const start = run;
    run += r.delta;
    return { label: r.label, delta: r.delta, range: [Math.min(start, run), Math.max(start, run)] as [number, number] };
  });
  data.push({ label: "Total change", delta: total, range: [Math.min(0, total), Math.max(0, total)] });
  return (
    <ChartFrame title={title} table={{ head: ["Line", "Change"], rows: data.map((d) => [d.label, formatINR(d.delta, { sign: true })]) }} legend={[{ label: "Spend rose", color: "var(--div-up)" }, { label: "Spend fell", color: "var(--div-down)" }]}>
      <div style={{ height: Math.max(160, data.length * 30 + 40) }}>
        <ResponsiveContainer>
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 0 }} barCategoryGap={4}>
            <CartesianGrid horizontal={false} stroke="var(--line)" />
            <XAxis type="number" {...AXIS} tickFormatter={(v: number) => formatINRCompact(v)} />
            <YAxis type="category" dataKey="label" {...AXIS} width={120} />
            <ReferenceLine x={0} stroke="var(--muted)" />
            <Tooltip cursor={{ fill: "var(--surface-2)" }} content={(p: TipProps) => (p.active && p.payload?.length ? <TipBox title={String(p.label)} rows={[{ label: "Change", value: formatINR(Number((p.payload[0]?.payload as { delta?: number } | undefined)?.delta ?? 0), { sign: true }) }]} /> : null)} />
            <Bar dataKey="range" radius={4}>
              {data.map((d, i) => (
                <Cell key={i} fill={i === data.length - 1 ? "var(--ink)" : d.delta > 0 ? "var(--div-up)" : "var(--div-down)"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

/** Grouped monthly bars for one measure split by a small set of series (≤ 4, fixed slots). */
export function GroupedBars({ data, series, title }: { data: Array<Record<string, number | string>>; series: Array<{ key: string; label: string; color: string }>; title?: string }) {
  return (
    <ChartFrame title={title} legend={series.map((s) => ({ label: s.label, color: s.color }))} table={{ head: ["Month", ...series.map((s) => s.label)], rows: data.map((d) => [formatMonth(String(d.month)), ...series.map((s) => formatINR(Number(d[s.key] ?? 0)))]) }}>
      <div className="h-56">
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="month" {...AXIS} tickFormatter={(m: string) => formatMonth(m).slice(0, 3)} />
            <YAxis {...AXIS} width={52} tickFormatter={(v: number) => formatINRCompact(v)} />
            <Tooltip
              cursor={{ fill: "var(--surface-2)" }}
              content={(p: TipProps) =>
                p.active && p.payload?.length ? <TipBox title={formatMonth(String(p.label))} rows={p.payload.map((x) => ({ label: String(series.find((s) => s.key === x.dataKey)?.label ?? x.name), value: formatINR(Number(x.value ?? 0)), color: x.color }))} /> : null
              }
            />
            {series.map((s) => (
              <Bar key={s.key} dataKey={s.key} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={28} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

/** Tiny inline sparkline (12 months), no axes. */
export function Sparkline({ values, width = 96, height = 24 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * (width - 4) + 2},${height - 2 - (v / max) * (height - 4)}`).join(" ");
  return (
    <svg width={width} height={height} aria-hidden className="overflow-visible">
      <polyline points={pts} fill="none" stroke="var(--series-1)" strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  );
}
