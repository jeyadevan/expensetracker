/** SPEC §5.5 — per-fund long-term math, milestones, raids. */
import { addMonths, monthOf, monthsBetween, type ISODate, type Month } from "./dates";
import { fromBps, fromInt, mul, nthRoot, ONE, pow, toPaiseCeil } from "./fixed";
import { divCeil, divRound, type Paise } from "./paise";

export type FundKind = "goal" | "sinking" | "emergency" | "chit" | "investment";
export type FundHealth = "on_track" | "at_risk" | "off_track" | "done" | "no_target";

export interface FundLike {
  id: string;
  kind: FundKind;
  targetPaise: Paise | null;
  targetDate: ISODate | null;
  savedPaise: Paise;
  /** annual inflation in basis points (600 = 6%) */
  inflationBps: number | null;
}

export interface Contribution {
  amountPaise: Paise;
  contributedOn: ISODate;
}

export interface FundMath {
  remaining: Paise;
  monthsLeft: number;
  requiredPm: Paise;
  inflatedTarget: Paise | null;
  requiredPmReal: Paise | null;
  actualPm: Paise;
  eta: Month | null;
  slippageMonths: number | null;
  health: FundHealth;
  progressBps: number;
}

/** Σ amounts per month for the last `n` complete months before `today`'s month, oldest first. */
export function monthlyNet(contributions: readonly Contribution[], today: ISODate, n = 3): Paise[] {
  const cur = monthOf(today);
  const out: Paise[] = [];
  for (let k = n; k >= 1; k--) {
    const m = addMonths(cur, -k);
    let s = 0;
    for (const c of contributions) if (monthOf(c.contributedOn) === m) s += c.amountPaise;
    out.push(s);
  }
  return out;
}

export function inflatedTarget(target: Paise, inflationBpsValue: number, monthsLeft: number): Paise {
  if (inflationBpsValue <= 0 || monthsLeft <= 0) return target;
  const monthly = nthRoot(ONE + fromBps(inflationBpsValue), 12);
  return toPaiseCeil(mul(fromInt(target), pow(monthly, monthsLeft)));
}

export function fundMath(f: FundLike, contributions: readonly Contribution[], today: ISODate): FundMath {
  const actualPm = divRound(monthlyNet(contributions, today, 3).reduce((a, b) => a + b, 0), 3);

  if (f.targetPaise === null) {
    return {
      remaining: 0,
      monthsLeft: 0,
      requiredPm: 0,
      inflatedTarget: null,
      requiredPmReal: null,
      actualPm,
      eta: null,
      slippageMonths: null,
      health: "no_target",
      progressBps: 0,
    };
  }

  const remaining = f.targetPaise - f.savedPaise;
  const monthsLeft = f.targetDate ? monthsBetween(today, f.targetDate) : 0;
  const progressBps = f.targetPaise > 0 ? Math.min(10_000, Math.max(0, divRound(f.savedPaise * 10_000, f.targetPaise))) : 0;

  if (remaining <= 0) {
    return {
      remaining: 0,
      monthsLeft,
      requiredPm: 0,
      inflatedTarget: f.targetPaise,
      requiredPmReal: 0,
      actualPm,
      eta: monthOf(today),
      slippageMonths: 0,
      health: "done",
      progressBps: 10_000,
    };
  }

  const denom = Math.max(monthsLeft, 1);
  const requiredPm = divCeil(remaining, denom);

  let infl: Paise | null = null;
  let requiredPmReal: Paise | null = null;
  if (f.inflationBps && f.inflationBps > 0) {
    infl = inflatedTarget(f.targetPaise, f.inflationBps, monthsLeft);
    requiredPmReal = Math.max(0, divCeil(infl - f.savedPaise, denom));
  }

  const eta = actualPm > 0 ? addMonths(monthOf(today), divCeil(remaining, actualPm)) : null;
  const slippageMonths = eta && f.targetDate ? monthsBetween(f.targetDate, eta) : null;

  const health: FundHealth = actualPm >= requiredPm ? "on_track" : actualPm * 10 >= requiredPm * 8 ? "at_risk" : "off_track";

  return { remaining, monthsLeft, requiredPm, inflatedTarget: infl, requiredPmReal, actualPm, eta, slippageMonths, health, progressBps };
}

export const MILESTONES = [25, 50, 75, 100] as const;

/** Milestones crossed going from `before` to `after` saved paise. */
export function crossedMilestones(target: Paise, before: Paise, after: Paise): number[] {
  if (target <= 0) return [];
  return MILESTONES.filter((m) => before * 100 < target * m && after * 100 >= target * m);
}

/** Months of delay a withdrawal causes at the current actual pace. */
export function raidDelayMonths(remainingBefore: Paise, withdrawal: Paise, actualPm: Paise): number | null {
  if (actualPm <= 0) return null;
  return divCeil(remainingBefore + withdrawal, actualPm) - divCeil(remainingBefore, actualPm);
}

/** Chit: months remaining and amount still to pay. */
export function chitStatus(c: { chitMonthlyPaise: Paise | null; chitMonthsTotal: number | null; chitMonthsPaid: number | null }) {
  const total = c.chitMonthsTotal ?? 0;
  const paid = c.chitMonthsPaid ?? 0;
  const left = Math.max(0, total - paid);
  return { monthsLeft: left, toPay: left * (c.chitMonthlyPaise ?? 0), progressBps: total > 0 ? divRound(paid * 10_000, total) : 0 };
}
