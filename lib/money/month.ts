/** SPEC §4.1 — month allocation, safe-to-spend, burn rate, pace. */
import { daysInMonth, dayOfMonth, monthOf, monthsBetween, type ISODate, type Month } from "./dates";
import { divFloor, mulDiv, type Paise } from "./paise";

export type PaceStatus = "on_track" | "at_risk" | "over";

export interface MonthAllocationInput {
  month: Month;
  today: ISODate;
  allocated: Paise;
  spentMtd: Paise;
}

export interface MonthAllocation {
  allocated: Paise;
  spentMtd: Paise;
  remaining: Paise;
  daysInMonth: number;
  daysElapsed: number;
  /** inclusive of today */
  daysLeft: number;
  safeToSpendDay: Paise;
  burnRate: Paise;
  projectedEom: Paise;
  pace: PaceStatus;
}

export function monthAllocation(i: MonthAllocationInput): MonthAllocation {
  const dim = daysInMonth(i.month);
  const rel = monthsBetween(i.month, monthOf(i.today));
  // past month → fully elapsed; future month → nothing elapsed yet
  const day = rel > 0 ? dim + 1 : rel < 0 ? 0 : dayOfMonth(i.today);
  const daysElapsed = Math.min(Math.max(day, 0), dim);
  const daysLeft = rel > 0 ? 0 : rel < 0 ? dim : dim - day + 1;
  const remaining = i.allocated - i.spentMtd;

  const safeToSpendDay = daysLeft > 0 ? Math.max(0, divFloor(remaining, daysLeft)) : 0;
  const burnRate = daysElapsed > 0 ? mulDiv(i.spentMtd, 1, daysElapsed) : 0;
  const projectedEom = daysElapsed > 0 ? mulDiv(i.spentMtd, dim, daysElapsed) : i.spentMtd;

  let pace: PaceStatus;
  if (projectedEom <= i.allocated) pace = "on_track";
  else if (projectedEom * 10 <= i.allocated * 11) pace = "at_risk";
  else pace = "over";

  return {
    allocated: i.allocated,
    spentMtd: i.spentMtd,
    remaining,
    daysInMonth: dim,
    daysElapsed,
    daysLeft,
    safeToSpendDay,
    burnRate,
    projectedEom,
    pace,
  };
}
