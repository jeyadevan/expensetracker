/** SPEC §4.2 — category caps, closed state and deduped alerts. */
import type { Month } from "./dates";
import { bps, type Paise } from "./paise";

export interface BudgetLine {
  categoryId: string;
  capPaise: Paise;
  rolloverEnabled: boolean;
  carriedInPaise: Paise;
  /** per-category threshold overrides, whole percent */
  warnPct?: number | null;
  criticalPct?: number | null;
}

export type CapState = "ok" | "near" | "closed";

export interface CapStatus {
  categoryId: string;
  effectiveCap: Paise;
  spent: Paise;
  remaining: Paise;
  /** used %, in basis points; null when the cap is 0 */
  usedBps: number | null;
  state: CapState;
  warnPct: number;
  criticalPct: number;
}

export interface Thresholds {
  warnPct: number;
  criticalPct: number;
}

export function effectiveCap(b: BudgetLine): Paise {
  return b.capPaise + (b.rolloverEnabled ? b.carriedInPaise : 0);
}

/** spent ≥ cap × pct/100, in integers */
function reached(spent: Paise, cap: Paise, pctValue: number): boolean {
  if (cap <= 0) return spent > 0;
  return spent * 100 >= cap * pctValue;
}

export function capStatus(b: BudgetLine, spent: Paise, t: Thresholds): CapStatus {
  const cap = effectiveCap(b);
  const warnPct = b.warnPct ?? t.warnPct;
  const criticalPct = b.criticalPct ?? t.criticalPct;
  const state: CapState = reached(spent, cap, criticalPct) ? "closed" : reached(spent, cap, warnPct) ? "near" : "ok";
  return {
    categoryId: b.categoryId,
    effectiveCap: cap,
    spent,
    remaining: cap - spent,
    usedBps: bps(spent, cap),
    state,
    warnPct,
    criticalPct,
  };
}

/** Sorted by used % descending (dashboard order). */
export function capStatuses(budgets: readonly BudgetLine[], spentByCategory: ReadonlyMap<string, Paise>, t: Thresholds): CapStatus[] {
  return budgets
    .map((b) => capStatus(b, spentByCategory.get(b.categoryId) ?? 0, t))
    .sort((a, b) => (b.usedBps ?? Number.MAX_SAFE_INTEGER) - (a.usedBps ?? Number.MAX_SAFE_INTEGER));
}

export type CapAlertType = "CATEGORY_NEAR_CAP" | "CATEGORY_CAP_REACHED";

export interface CapAlert {
  type: CapAlertType;
  severity: "warn" | "critical";
  categoryId: string;
  month: Month;
  threshold: number;
  dedupeKey: string;
  usedBps: number | null;
  spent: Paise;
  effectiveCap: Paise;
}

export function capDedupeKey(type: CapAlertType, categoryId: string, month: Month, threshold: number): string {
  return `${type}:${categoryId}:${month}:${threshold}`;
}

/**
 * Returns the alerts that should fire now. An alert fires once per threshold
 * per category per month: anything whose dedupe key already exists is skipped.
 */
export function evaluateCapAlerts(statuses: readonly CapStatus[], month: Month, existingKeys: ReadonlySet<string>): CapAlert[] {
  const out: CapAlert[] = [];
  for (const s of statuses) {
    const checks: [CapAlertType, "warn" | "critical", number][] = [
      ["CATEGORY_NEAR_CAP", "warn", s.warnPct],
      ["CATEGORY_CAP_REACHED", "critical", s.criticalPct],
    ];
    for (const [type, severity, threshold] of checks) {
      if (!reached(s.spent, s.effectiveCap, threshold)) continue;
      const dedupeKey = capDedupeKey(type, s.categoryId, month, threshold);
      if (existingKeys.has(dedupeKey)) continue;
      out.push({ type, severity, categoryId: s.categoryId, month, threshold, dedupeKey, usedBps: s.usedBps, spent: s.spent, effectiveCap: s.effectiveCap });
    }
  }
  return out;
}

/** Rollover at month close: unspent (never negative) carries into next month. */
export function rolloverCarry(b: BudgetLine, spent: Paise): Paise {
  if (!b.rolloverEnabled) return 0;
  return Math.max(0, effectiveCap(b) - spent);
}
