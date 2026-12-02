/** SPEC §8.3 / §5.8 — 12-month forward projection and what-if. */
import { addMonths, monthsBetween, type Month } from "./dates";
import { divCeil, type Paise } from "./paise";

export interface ProjectionFund {
  id: string;
  name: string;
  savedPaise: Paise;
  targetPaise: Paise | null;
  targetMonth: Month | null;
  /** projected monthly contribution (actual_pm by default) */
  pmPaise: Paise;
  /** required per month, for the overlay line */
  requiredPmPaise: Paise;
}

export interface ProjectionInput {
  startMonth: Month;
  months: number;
  incomePaise: Paise | null;
  commitmentsPaise: Paise;
  variableSpendPaise: Paise;
  funds: readonly ProjectionFund[];
}

export interface WhatIf {
  incomeDeltaPaise?: Paise;
  extraPmPaise?: Paise;
  extraToFundId?: string;
  pushMonths?: Record<string, number>;
  dropFundIds?: readonly string[];
}

export interface ProjectionPoint {
  month: Month;
  balances: Record<string, Paise>;
  required: Record<string, Paise>;
  totalSaved: Paise;
  netCashPaise: Paise | null;
  endingCashPaise: Paise | null;
}

export interface ProjectionResult {
  points: ProjectionPoint[];
  reached: Record<string, Month | null>;
  slippage: Record<string, number | null>;
  assumptions: string[];
}

export function project(i: ProjectionInput, w: WhatIf = {}): ProjectionResult {
  const funds = i.funds
    .filter((f) => !w.dropFundIds?.includes(f.id))
    .map((f) => ({
      ...f,
      targetMonth: f.targetMonth && w.pushMonths?.[f.id] ? addMonths(f.targetMonth, w.pushMonths[f.id] ?? 0) : f.targetMonth,
      pmPaise: f.pmPaise + (w.extraPmPaise && w.extraToFundId === f.id ? w.extraPmPaise : 0),
    }));
  const income = i.incomePaise === null ? null : i.incomePaise + (w.incomeDeltaPaise ?? 0);
  const bal: Record<string, Paise> = Object.fromEntries(funds.map((f) => [f.id, f.savedPaise]));
  const reached: Record<string, Month | null> = Object.fromEntries(funds.map((f) => [f.id, f.targetPaise !== null && f.savedPaise >= f.targetPaise ? i.startMonth : null]));
  const points: ProjectionPoint[] = [];
  let cash: Paise | null = income === null ? null : 0;

  for (let k = 0; k < i.months; k++) {
    const month = addMonths(i.startMonth, k);
    const contrib = funds.reduce((s, f) => s + f.pmPaise, 0);
    const required: Record<string, Paise> = {};
    for (const f of funds) {
      bal[f.id] = (bal[f.id] ?? 0) + f.pmPaise;
      if (f.targetPaise !== null && reached[f.id] === null && (bal[f.id] ?? 0) >= f.targetPaise) reached[f.id] = month;
      required[f.id] = f.savedPaise + f.requiredPmPaise * (k + 1);
    }
    const net = income === null ? null : income - i.commitmentsPaise - i.variableSpendPaise - contrib;
    if (cash !== null && net !== null) cash += net;
    points.push({ month, balances: { ...bal }, required, totalSaved: Object.values(bal).reduce((a, b) => a + b, 0), netCashPaise: net, endingCashPaise: cash });
  }

  // reach month beyond the window, at constant pace
  for (const f of funds) {
    if (reached[f.id] !== null || f.targetPaise === null || f.pmPaise <= 0) continue;
    const need = f.targetPaise - f.savedPaise;
    reached[f.id] = addMonths(i.startMonth, divCeil(need, f.pmPaise) - 1);
  }
  const slippage: Record<string, number | null> = {};
  for (const f of funds) {
    const r = reached[f.id];
    slippage[f.id] = r && f.targetMonth ? monthsBetween(f.targetMonth, r) : null;
  }

  return {
    points,
    reached,
    slippage,
    assumptions: [
      income === null ? "Income: not yet entered" : `Income per month held constant`,
      "Commitments held at the latest month's level",
      "Variable spend at the trailing 3-month average",
      "Each fund grows at its actual per-month pace (last 3 complete months) unless changed in What-if",
      "No investment returns are assumed",
    ],
  };
}

/** A chit as the Plan screen draws it — kept apart from `project()` so goals, what-if and cash are unchanged. */
export interface ChitPlanInput {
  savedPaise: Paise;
  monthlyPaise: Paise | null;
  monthsTotal: number | null;
  /** first month of the chit, when it has not started yet */
  startMonth: Month | null;
}

export interface ChitPlan {
  /** balance at the end of each month from `startMonth`, length `months` */
  balances: Paise[];
  /** monthly × months; null when either is not entered */
  totalPaise: Paise | null;
  /** month the last payment goes in; null when terms are not entered */
  paidUpMonth: Month | null;
}

/**
 * Chit schedule: today's balance, then one fixed payment a month from next month (or from the chit's
 * start month, if later) until monthly × months is paid in, then held flat. The payout is not drawn: it
 * can come before the last payment (an early auction win), so only its month is shown beside the line.
 * Without monthly and months the balance is held flat.
 */
export function chitPlan(c: ChitPlanInput, startMonth: Month, months: number): ChitPlan {
  const totalPaise = c.monthlyPaise && c.monthsTotal ? c.monthlyPaise * c.monthsTotal : null;
  const firstPay = c.startMonth && c.startMonth > addMonths(startMonth, 1) ? c.startMonth : addMonths(startMonth, 1);
  let bal = c.savedPaise;
  let paidUpMonth: Month | null = totalPaise !== null && bal >= totalPaise ? startMonth : null;
  const balances: Paise[] = [];
  for (let k = 0; k < months; k++) {
    const month = addMonths(startMonth, k);
    if (totalPaise !== null && c.monthlyPaise && month >= firstPay && bal < totalPaise) {
      bal = Math.min(totalPaise, bal + c.monthlyPaise);
      if (bal >= totalPaise) paidUpMonth = month;
    }
    balances.push(bal);
  }
  if (paidUpMonth === null && totalPaise !== null && c.monthlyPaise) {
    // beyond the window, at one payment a month
    const left = divCeil(totalPaise - bal, c.monthlyPaise);
    const last = addMonths(startMonth, months - 1);
    paidUpMonth = addMonths(firstPay > last ? firstPay : last, firstPay > last ? left - 1 : left);
  }
  return { balances, totalPaise, paidUpMonth };
}
