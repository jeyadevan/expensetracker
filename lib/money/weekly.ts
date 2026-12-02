/** SPEC §4.3 — weekly check. */
import { addDays, daysBetween, type ISODate } from "./dates";
import { mulDiv, type Paise } from "./paise";

export interface WeekExpense {
  id: string;
  categoryId: string;
  amountPaise: Paise;
  spentOn: ISODate;
}

export interface WeeklyCheckInput {
  weekStart: ISODate;
  allocated: Paise;
  daysInMonth: number;
  expenses: readonly WeekExpense[];
  /** variance of earlier weeks, most recent last */
  previousVariances: readonly Paise[];
  /** categories that crossed their cap this week (from cap statuses) */
  closedCategoryIds?: readonly string[];
}

export interface WeeklyCheck {
  weekStart: ISODate;
  weekEnd: ISODate;
  plannedWeek: Paise;
  spentWeek: Paise;
  variance: Paise;
  topCategoryId: string | null;
  topCategorySpent: Paise;
  biggestExpense: WeekExpense | null;
  streak: number;
  closedCategoryIds: string[];
  /** one suggested corrective cap change for the coming week */
  suggestion: { categoryId: string; cutPaise: Paise } | null;
}

export function weeklyCheck(i: WeeklyCheckInput): WeeklyCheck {
  const weekEnd = addDays(i.weekStart, 6);
  const inWeek = i.expenses.filter((e) => {
    const d = daysBetween(i.weekStart, e.spentOn);
    return d >= 0 && d <= 6;
  });
  const plannedWeek = mulDiv(i.allocated, 7, i.daysInMonth);
  let spentWeek = 0;
  const byCat = new Map<string, Paise>();
  let biggest: WeekExpense | null = null;
  for (const e of inWeek) {
    spentWeek += e.amountPaise;
    byCat.set(e.categoryId, (byCat.get(e.categoryId) ?? 0) + e.amountPaise);
    if (!biggest || e.amountPaise > biggest.amountPaise) biggest = e;
  }
  let topCategoryId: string | null = null;
  let topCategorySpent = 0;
  for (const [c, v] of byCat) {
    if (v > topCategorySpent) {
      topCategoryId = c;
      topCategorySpent = v;
    }
  }
  const variance = plannedWeek - spentWeek;

  let streak = 0;
  if (variance >= 0) {
    streak = 1;
    for (let k = i.previousVariances.length - 1; k >= 0; k--) {
      if ((i.previousVariances[k] ?? -1) >= 0) streak++;
      else break;
    }
  }

  const suggestion = variance < 0 && topCategoryId ? { categoryId: topCategoryId, cutPaise: Math.min(-variance, topCategorySpent) } : null;

  return {
    weekStart: i.weekStart,
    weekEnd,
    plannedWeek,
    spentWeek,
    variance,
    topCategoryId,
    topCategorySpent,
    biggestExpense: biggest,
    streak,
    closedCategoryIds: [...(i.closedCategoryIds ?? [])],
    suggestion,
  };
}
