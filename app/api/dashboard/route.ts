import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { q, route } from "@/lib/server/http";
import * as s from "@/drizzle/schema";
import { addDays, firstOfMonth, lastOfMonth, monthOf, todayIST } from "@/lib/money/dates";
import { monthAllocation } from "@/lib/money/month";
import { capStatuses } from "@/lib/money/caps";
import { householdPosition, settledSubtotal } from "@/lib/money/household";
import { budgetLines, contributionsBetween, expensesBetween, monthContext, redactExpense, spendByCanonical } from "@/lib/server/data";
import { evaluateGoals } from "@/lib/server/jobs";

export const GET = route({}, async ({ db, req, householdId, userId }) => {
  const today = todayIST();
  const month = q(req, "month") ?? monthOf(today);
  const who = q(req, "who") ?? "all";
  const ctx = await monthContext(db, householdId, month);
  const [allExp, contribs] = await Promise.all([expensesBetween(db, householdId, firstOfMonth(month), lastOfMonth(month)), contributionsBetween(db, householdId, firstOfMonth(month), lastOfMonth(month))]);
  const exp = who === "all" ? allExp : allExp.filter((e) => e.paidByUserId === who);
  const fundById = new Map(ctx.funds.map((f) => [f.id, f]));
  const flows = contribs
    .filter((c) => c.amountPaise > 0 && c.source !== "payout")
    .filter((c) => who === "all" || c.paidByUserId === who)
    .map((c) => ({ amountPaise: c.amountPaise, isChit: fundById.get(c.fundId)?.kind === "chit", paidByUserId: c.paidByUserId }));
  const incomes = ctx.income.rows.filter((r) => who === "all" || r.userId === who).map((r) => ({ userId: r.userId ?? "", amountPaise: r.amountPaise }));

  const hhExp = exp.map((e) => ({ amountPaise: e.amountPaise, block: ctx.catById.get(e.categoryId)?.block ?? ("house" as const), paidByUserId: e.paidByUserId, split: e.split, status: e.status }));
  const position = householdPosition(incomes, hhExp, flows);

  // savings-first: fixed commitments were taken off the top, so only non-commitment spend draws down the allocation
  const spentForAllocation = ctx.mode === "spend_first" ? position.expense : position.variableSpend + position.extraSpend;
  const allocation = monthAllocation({ month, today, allocated: ctx.allocated, spentMtd: spentForAllocation });

  const spent = spendByCanonical(allExp, ctx.cats);
  const caps = capStatuses(budgetLines(ctx.budgets, ctx.catById), spent, { warnPct: ctx.settings.warnThreshold, criticalPct: ctx.settings.criticalThreshold }).map((st) => {
    const c = ctx.catById.get(st.categoryId);
    return { ...st, name: c?.name ?? "?", icon: c?.icon ?? "🧾", color: c?.color ?? "#64748b" };
  });

  const pending = (
    await db
      .select()
      .from(s.weekReviews)
      .where(and(eq(s.weekReviews.householdId, householdId), eq(s.weekReviews.status, "pending")))
      .orderBy(desc(s.weekReviews.weekStart))
      .limit(1)
  )[0];
  const unread = await db
    .select({ n: sql<number>`count(*)` })
    .from(s.alerts)
    .where(and(eq(s.alerts.householdId, householdId), isNull(s.alerts.readAt), isNull(s.alerts.dismissedAt)));

  // logging streak: consecutive days up to today with at least one entry
  const recent = await expensesBetween(db, householdId, addDays(today, -60), today);
  const days = new Set(recent.map((e) => e.spentOn));
  let streak = 0;
  for (let d = days.has(today) ? today : addDays(today, -1); days.has(d); d = addDays(d, -1)) streak++;

  const goals = month === monthOf(today) ? await evaluateGoals(db, householdId, month, today) : [];

  return {
    month,
    today,
    who,
    mode: ctx.mode,
    incomeEntered: ctx.expectedIncome !== null,
    allocationSource: ctx.mode === "spend_first" ? "manual" : ctx.expectedIncome === null ? "caps" : "derived",
    allocation,
    position,
    committedSavingsPlanned: ctx.monthPlan.committedSavings,
    fixedRecurring: ctx.fixedRecurring,
    caps,
    last5: exp.slice(0, 5).map((e) => redactExpense(e, userId)),
    settled: settledSubtotal(hhExp),
    pendingSubtotal: hhExp.filter((e) => e.status === "planned").reduce((a, e) => a + e.amountPaise, 0),
    pendingReview: pending ? { ...pending, topCategoryName: pending.topCategoryId ? (ctx.catById.get(pending.topCategoryId)?.name ?? null) : null } : null,
    unreadAlerts: Number(unread[0]?.n ?? 0),
    feasibility: ctx.feasibility ? { status: ctx.feasibility.status, gap: ctx.feasibility.gap, headroom: ctx.feasibility.headroom } : null,
    goals: goals.map((g) => ({ id: g.goal.id, type: g.goal.type, categoryId: g.goal.categoryId, ...g.progress })),
    logStreak: streak,
  };
});
