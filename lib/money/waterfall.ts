/** SPEC §5.4 — funding waterfall. distribute(amount, funds, settings) → contributions[] */
import { addMonths, monthOf, monthsBetween, type ISODate } from "./dates";
import { mulDiv, type Paise } from "./paise";
import type { FundKind } from "./funds";

export interface WaterfallFund {
  id: string;
  name: string;
  kind: FundKind;
  status: "active" | "paused" | "done";
  priority: number;
  targetPaise: Paise | null;
  targetDate: ISODate | null;
  savedPaise: Paise;
  /** null = no monthly cap */
  monthlyCapPaise: Paise | null;
  /** already contributed in the current month (counts against the cap) */
  contributedThisMonth: Paise;
}

export interface WaterfallSettings {
  today: ISODate;
  emergencyFundMonths: number;
  avgMonthlyExpensePaise: Paise;
}

export type WaterfallStep = "sinking_due" | "emergency" | "goal" | "remainder";

export interface WaterfallContribution {
  fundId: string;
  fundName: string;
  amountPaise: Paise;
  step: WaterfallStep;
}

export interface WaterfallResult {
  contributions: WaterfallContribution[];
  unallocated: Paise;
}

function capRoom(f: WaterfallFund, given: Paise): Paise {
  if (f.monthlyCapPaise === null) return Number.MAX_SAFE_INTEGER;
  return Math.max(0, f.monthlyCapPaise - f.contributedThisMonth - given);
}

function targetRoom(f: WaterfallFund, given: Paise, target: Paise | null): Paise {
  if (target === null) return 0;
  return Math.max(0, target - f.savedPaise - given);
}

export function emergencyTarget(s: WaterfallSettings): Paise {
  return s.emergencyFundMonths * s.avgMonthlyExpensePaise;
}

export function distribute(amount: Paise, funds: readonly WaterfallFund[], s: WaterfallSettings): WaterfallResult {
  let left = Math.max(0, amount);
  const given = new Map<string, Paise>();
  const out: WaterfallContribution[] = [];
  const active = funds.filter((f) => f.status === "active" && f.kind !== "chit" && f.kind !== "investment");

  const give = (f: WaterfallFund, limit: Paise, step: WaterfallStep) => {
    if (left <= 0) return;
    const g = given.get(f.id) ?? 0;
    const amt = Math.min(left, limit, capRoom(f, g));
    if (amt <= 0) return;
    given.set(f.id, g + amt);
    left -= amt;
    const existing = out.find((c) => c.fundId === f.id && c.step === step);
    if (existing) existing.amountPaise += amt;
    else out.push({ fundId: f.id, fundName: f.name, amountPaise: amt, step });
  };

  const horizon = addMonths(monthOf(s.today), 3);
  const byDate = (a: WaterfallFund, b: WaterfallFund) => (a.targetDate ?? "9999").localeCompare(b.targetDate ?? "9999");

  // 1. Sinking funds due within 3 months
  active
    .filter((f) => f.kind === "sinking" && f.targetDate !== null && monthsBetween(f.targetDate, horizon) >= 0)
    .sort(byDate)
    .forEach((f) => give(f, targetRoom(f, given.get(f.id) ?? 0, f.targetPaise), "sinking_due"));

  // 2. Emergency fund up to months × avg expense
  const eTarget = emergencyTarget(s);
  active.filter((f) => f.kind === "emergency").forEach((f) => give(f, targetRoom(f, given.get(f.id) ?? 0, f.targetPaise ?? eTarget), "emergency"));

  // 3. Goals by priority, ties → nearest target date
  active
    .filter((f) => f.kind === "goal" || f.kind === "sinking")
    .sort((a, b) => a.priority - b.priority || byDate(a, b))
    .forEach((f) => give(f, targetRoom(f, given.get(f.id) ?? 0, f.targetPaise), "goal"));

  // 4. Remainder → longest-horizon active fund (still capped)
  if (left > 0) {
    const longest = [...active].filter((f) => f.kind !== "emergency").sort((a, b) => -byDate(a, b))[0];
    if (longest) give(longest, Number.MAX_SAFE_INTEGER, "remainder");
  }

  return { contributions: out, unallocated: left };
}

/** "₹12,400 surplus → Emergency ₹5,000, Car ₹7,400" */
export function describeDistribution(amount: Paise, r: WaterfallResult, fmt: (p: Paise) => string): string {
  const parts = r.contributions.map((c) => `${c.fundName} ${fmt(c.amountPaise)}`);
  if (r.unallocated > 0) parts.push(`unallocated ${fmt(r.unallocated)}`);
  return `${fmt(amount)} surplus → ${parts.join(", ") || "nothing to fund"}`;
}

/** Average monthly expense for the emergency target, rounded to the whole rupee. */
export function averageMonthly(totals: readonly Paise[]): Paise {
  if (totals.length === 0) return 0;
  return mulDiv(totals.reduce((a, b) => a + b, 0), 1, totals.length * 100) * 100;
}
