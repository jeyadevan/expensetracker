/** SPEC §7 — month comparison engine with category-drift resolution. */
import { daysInMonth, type Month } from "./dates";
import { bps, mulDiv, type Paise } from "./paise";
import type { Block } from "./household";

export interface CategoryRef {
  id: string;
  name: string;
  block: Block;
  mergedIntoId: string | null;
}

/** Follow merged_into_id chains to the canonical category. */
export function canonicalId(id: string, byId: ReadonlyMap<string, CategoryRef>): string {
  let cur = id;
  const seen = new Set<string>();
  for (;;) {
    const c = byId.get(cur);
    if (!c?.mergedIntoId || seen.has(cur)) return cur;
    seen.add(cur);
    cur = c.mergedIntoId;
  }
}

export interface SnapshotLine {
  key: string;
  label: string;
  block: Block;
  amountPaise: Paise;
}

export interface MonthSnapshot {
  month: Month;
  lines: SnapshotLine[];
}

/** Build a snapshot from raw rows: expenses by canonical category plus chit/fund outflows as commitment lines. */
export function buildSnapshot(
  month: Month,
  expenses: ReadonlyArray<{ categoryId: string; amountPaise: Paise }>,
  categories: readonly CategoryRef[],
  fundLines: ReadonlyArray<{ fundId: string; name: string; amountPaise: Paise }> = [],
): MonthSnapshot {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const acc = new Map<string, SnapshotLine>();
  for (const e of expenses) {
    const id = canonicalId(e.categoryId, byId);
    const c = byId.get(id);
    const key = `cat:${id}`;
    const line = acc.get(key) ?? { key, label: c?.name ?? id, block: c?.block ?? "house", amountPaise: 0 };
    line.amountPaise += e.amountPaise;
    acc.set(key, line);
  }
  for (const f of fundLines) {
    const key = `fund:${f.fundId}`;
    const line = acc.get(key) ?? { key, label: f.name, block: "commitment" as Block, amountPaise: 0 };
    line.amountPaise += f.amountPaise;
    acc.set(key, line);
  }
  return { month, lines: [...acc.values()] };
}

export type DeltaClass = "new" | "stopped" | "spike" | "creeping" | "improved" | "flat" | "up";

export interface CompareRow {
  key: string;
  label: string;
  block: Block;
  base: Paise;
  compare: Paise;
  delta: Paise;
  deltaBps: number | null;
  baseDaily: Paise;
  compareDaily: Paise;
  cls: DeltaClass;
}

export interface Comparison {
  baseMonth: Month;
  compareMonth: Month | string;
  baseTotal: Paise;
  compareTotal: Paise;
  totalDelta: Paise;
  rows: CompareRow[];
  /** signed contributions, largest |delta| first; Σ = totalDelta exactly */
  waterfall: Array<{ key: string; label: string; block: Block; delta: Paise }>;
  byBlock: Record<Block, { base: Paise; compare: Paise; delta: Paise }>;
}

/** 'spike' if delta > 2σ of the trailing series — computed without square roots. */
function beyondTwoSigma(delta: number, series: readonly number[]): boolean {
  const n = series.length;
  if (n < 2 || delta <= 0) return false;
  const s1 = series.reduce((a, b) => a + BigInt(b), 0n);
  const s2 = series.reduce((a, b) => a + BigInt(b) * BigInt(b), 0n);
  const N = BigInt(n);
  const varTimesN2 = N * s2 - s1 * s1; // = n² · variance
  const d = BigInt(delta);
  return N * N * d * d > 4n * varTimesN2;
}

export function classify(base: Paise, compare: Paise, history: readonly Paise[] = []): DeltaClass {
  if (compare === 0 && base > 0) return "new";
  if (base === 0 && compare > 0) return "stopped";
  if (base === 0 && compare === 0) return "flat";
  const delta = base - compare;
  const dBps = bps(delta, compare) ?? 0;
  const trail = history.slice(-6);
  if (dBps >= 5_000 || (trail.length >= 3 && beyondTwoSigma(delta, trail))) return "spike";
  // creeping: last three months (two history + base) never fall, rise overall, each step < 50%
  const last = [...history.slice(-2), base];
  if (last.length === 3) {
    const [a, b, c] = last as [number, number, number];
    const stepOk = (x: number, y: number) => y >= x && (x === 0 ? y === 0 : (y - x) * 2 < x);
    if (c > a && stepOk(a, b) && stepOk(b, c)) return "creeping";
  }
  if (dBps <= -1_000) return "improved";
  if (Math.abs(dBps) < 1_000) return "flat";
  return "up";
}

export function compareSnapshots(
  base: MonthSnapshot,
  compare: MonthSnapshot,
  opts: { history?: ReadonlyMap<string, readonly Paise[]>; compareDays?: number; compareLabel?: string } = {},
): Comparison {
  const keys = new Map<string, { label: string; block: Block }>();
  for (const l of [...compare.lines, ...base.lines]) keys.set(l.key, { label: l.label, block: l.block });
  const amt = (s: MonthSnapshot, k: string) => s.lines.filter((l) => l.key === k).reduce((a, l) => a + l.amountPaise, 0);
  const bDays = daysInMonth(base.month);
  const cDays = opts.compareDays ?? (/^\d{4}-\d{2}$/.test(compare.month) ? daysInMonth(compare.month) : bDays);

  const rows: CompareRow[] = [];
  for (const [key, meta] of keys) {
    const b = amt(base, key);
    const c = amt(compare, key);
    const delta = b - c;
    rows.push({
      key,
      label: meta.label,
      block: meta.block,
      base: b,
      compare: c,
      delta,
      deltaBps: bps(delta, c),
      baseDaily: mulDiv(b, 1, bDays),
      compareDaily: mulDiv(c, 1, cDays),
      cls: classify(b, c, opts.history?.get(key) ?? [c]),
    });
  }
  rows.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta) || x.label.localeCompare(y.label));

  const baseTotal = rows.reduce((s, r) => s + r.base, 0);
  const compareTotal = rows.reduce((s, r) => s + r.compare, 0);
  const byBlock = { commitment: { base: 0, compare: 0, delta: 0 }, house: { base: 0, compare: 0, delta: 0 }, extra: { base: 0, compare: 0, delta: 0 } };
  for (const r of rows) {
    byBlock[r.block].base += r.base;
    byBlock[r.block].compare += r.compare;
    byBlock[r.block].delta += r.delta;
  }
  return {
    baseMonth: base.month,
    compareMonth: opts.compareLabel ?? compare.month,
    baseTotal,
    compareTotal,
    totalDelta: baseTotal - compareTotal,
    rows,
    waterfall: rows.filter((r) => r.delta !== 0).map((r) => ({ key: r.key, label: r.label, block: r.block, delta: r.delta })),
    byBlock,
  };
}

/** Trailing N-month average snapshot (for "vs 3/6/12-month average"). */
export function averageSnapshot(snapshots: readonly MonthSnapshot[], label: string): MonthSnapshot {
  const acc = new Map<string, SnapshotLine>();
  for (const s of snapshots)
    for (const l of s.lines) {
      const x = acc.get(l.key) ?? { ...l, amountPaise: 0 };
      x.amountPaise += l.amountPaise;
      acc.set(l.key, x);
    }
  const n = Math.max(snapshots.length, 1);
  return { month: label, lines: [...acc.values()].map((l) => ({ ...l, amountPaise: mulDiv(l.amountPaise, 1, n) })) };
}

/** One-sentence explanation from the waterfall, e.g. for §7.2. */
export function explain(c: Comparison, fmt: (p: Paise) => string, top = 4): string {
  const dir = c.totalDelta < 0 ? "fell" : c.totalDelta > 0 ? "rose" : "was unchanged";
  if (c.totalDelta === 0 && c.waterfall.length === 0) return "No change.";
  const parts = c.waterfall.slice(0, top).map((w) => `${w.label} ${w.delta > 0 ? "+" : "−"}${fmt(Math.abs(w.delta))}`);
  return `${dir === "was unchanged" ? "Total was unchanged" : `Total ${dir} ${fmt(Math.abs(c.totalDelta))}`}: ${parts.join(", ")}.`;
}
