/** SPEC §5.7 — monthly goals: five auto-evaluated types behind one interface. */
import { addDays, daysInMonth, firstOfMonth, monthOf, monthsBetween, dayOfMonth, type ISODate, type Month } from "./dates";
import { mulDiv, type Paise } from "./paise";

export type MonthGoalType = "save_amount" | "cap_category" | "reduce_vs_avg" | "no_spend_days" | "log_streak";

export interface MonthGoal {
  id: string;
  type: MonthGoalType;
  /** paise for money goals; pct for reduce_vs_avg; days for no_spend_days; unused for log_streak */
  targetValue: number;
  categoryId?: string | null;
}

export interface GoalContext {
  month: Month;
  /** evaluation date; at month close pass the last day of the month */
  asOf: ISODate;
  expenses: ReadonlyArray<{ categoryId: string; amountPaise: Paise; spentOn: ISODate }>;
  /** net fund contributions dated in the month (chits included) */
  fundContributionsPaise: Paise;
  /** category → trailing 3 complete months' spend (for reduce_vs_avg) */
  trailingCategorySpend?: ReadonlyMap<string, readonly Paise[]>;
  /** days on which anything was logged (created), for log_streak; defaults to spent_on days */
  loggedDays?: ReadonlySet<ISODate>;
}

export interface GoalProgress {
  /** current measured value in the goal's own unit */
  value: number;
  /** the threshold the value is compared against */
  target: number;
  met: boolean;
  /** 0..10000 for a progress ring */
  progressBps: number;
  /** projection to month end says the goal will be missed */
  offPace: boolean;
  /** display direction: 'at_least' goals need value ≥ target; 'at_most' need value ≤ target */
  direction: "at_least" | "at_most";
}

function elapsedDays(ctx: GoalContext): { dim: number; elapsed: number } {
  const dim = daysInMonth(ctx.month);
  const rel = monthsBetween(ctx.month, monthOf(ctx.asOf));
  const elapsed = rel > 0 ? dim : rel < 0 ? 0 : dayOfMonth(ctx.asOf);
  return { dim, elapsed };
}

function ring(value: number, target: number): number {
  if (target <= 0) return value >= target ? 10_000 : 0;
  return Math.max(0, Math.min(10_000, mulDiv(value, 10_000, target)));
}

function categorySpend(ctx: GoalContext, categoryId: string | null | undefined): Paise {
  return ctx.expenses.filter((e) => e.categoryId === categoryId && monthOf(e.spentOn) === ctx.month).reduce((s, e) => s + e.amountPaise, 0);
}

type Evaluator = (g: MonthGoal, ctx: GoalContext) => GoalProgress;

const evaluators: Record<MonthGoalType, Evaluator> = {
  save_amount(g, ctx) {
    const { dim, elapsed } = elapsedDays(ctx);
    const v = ctx.fundContributionsPaise;
    const projected = elapsed > 0 ? mulDiv(v, dim, elapsed) : v;
    return { value: v, target: g.targetValue, met: v >= g.targetValue, progressBps: ring(v, g.targetValue), offPace: projected < g.targetValue, direction: "at_least" };
  },
  cap_category(g, ctx) {
    const { dim, elapsed } = elapsedDays(ctx);
    const v = categorySpend(ctx, g.categoryId);
    const projected = elapsed > 0 ? mulDiv(v, dim, elapsed) : v;
    return { value: v, target: g.targetValue, met: v <= g.targetValue, progressBps: ring(v, g.targetValue), offPace: projected > g.targetValue, direction: "at_most" };
  },
  reduce_vs_avg(g, ctx) {
    const { dim, elapsed } = elapsedDays(ctx);
    const trail = (g.categoryId && ctx.trailingCategorySpend?.get(g.categoryId)) || [];
    const avg = trail.length ? mulDiv(trail.reduce((a, b) => a + b, 0), 1, trail.length) : 0;
    const limit = mulDiv(avg, 100 - g.targetValue, 100);
    const v = categorySpend(ctx, g.categoryId);
    const projected = elapsed > 0 ? mulDiv(v, dim, elapsed) : v;
    return { value: v, target: limit, met: v <= limit, progressBps: ring(v, limit), offPace: projected > limit, direction: "at_most" };
  },
  no_spend_days(g, ctx) {
    const { dim, elapsed } = elapsedDays(ctx);
    const spendDays = new Set(ctx.expenses.filter((e) => monthOf(e.spentOn) === ctx.month && e.amountPaise > 0).map((e) => e.spentOn));
    let free = 0;
    for (let d = 0; d < elapsed; d++) if (!spendDays.has(addDays(firstOfMonth(ctx.month), d))) free++;
    const projected = elapsed > 0 ? mulDiv(free, dim, elapsed) : 0;
    const maxPossible = free + (dim - elapsed);
    return { value: free, target: g.targetValue, met: free >= g.targetValue, progressBps: ring(free, g.targetValue), offPace: projected < g.targetValue || maxPossible < g.targetValue, direction: "at_least" };
  },
  log_streak(_g, ctx) {
    const { elapsed, dim } = elapsedDays(ctx);
    const logged = ctx.loggedDays ?? new Set(ctx.expenses.map((e) => e.spentOn));
    let days = 0;
    for (let d = 0; d < elapsed; d++) if (logged.has(addDays(firstOfMonth(ctx.month), d))) days++;
    return { value: days, target: elapsed, met: days === elapsed && elapsed === dim, progressBps: ring(days, dim), offPace: days < elapsed, direction: "at_least" };
  },
};

export function evaluateGoal(g: MonthGoal, ctx: GoalContext): GoalProgress {
  return evaluators[g.type](g, ctx);
}

/** One MONTH_GOAL_OFF_PACE alert once ~70% of the month has passed. */
export function shouldAlertOffPace(ctx: GoalContext, p: GoalProgress): boolean {
  const { dim, elapsed } = elapsedDays(ctx);
  return elapsed * 10 >= dim * 7 && !p.met && p.offPace;
}

/** Consecutive met months ending at the latest result. statuses oldest → newest. */
export function goalStreak(statuses: ReadonlyArray<"met" | "missed" | "active">): number {
  let n = 0;
  for (let k = statuses.length - 1; k >= 0; k--) {
    if (statuses[k] === "met") n++;
    else if (statuses[k] === "active" && k === statuses.length - 1) continue;
    else break;
  }
  return n;
}

export const GOAL_LABELS: Record<MonthGoalType, string> = {
  save_amount: "Save amount",
  cap_category: "Keep a category under",
  reduce_vs_avg: "Cut vs 3-month average",
  no_spend_days: "No-spend days",
  log_streak: "Log every day",
};
