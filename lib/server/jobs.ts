/** Scheduled work: recurring auto-post, weekly check, month close, reminders. All idempotent. */
import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { DB } from "@/lib/db";
import * as s from "@/drizzle/schema";
import { addDays, addMonths, daysBetween, daysInMonth, firstOfMonth, lastOfMonth, monthOf, startOfWeek, todayIST, type Month } from "@/lib/money/dates";
import { weeklyCheck } from "@/lib/money/weekly";
import { rolloverCarry } from "@/lib/money/caps";
import { evaluateGoal, shouldAlertOffPace } from "@/lib/money/goals";
import { formatINR } from "@/lib/money/paise";
import { budgetLines, contributionsBetween, evaluateMonthAlerts, expensesBetween, insertAlert, loadSettings, monthContext, refreshFundSaved, spendByCanonical } from "./data";
import { sendPushToHousehold } from "./push";
import { uid } from "./http";

function advance(rule: s.RecurringRule, from: string): string {
  if (rule.cadence === "weekly") return addDays(from, 7);
  const months = rule.cadence === "yearly" ? 12 : 1;
  const m = addMonths(monthOf(from), months);
  return `${m}-${String(Math.min(rule.dayOfMonth, daysInMonth(m))).padStart(2, "0")}`;
}

/** Post every due recurring rule (EMIs, rent, chits) up to `today`; 2-day-ahead "due" alerts. */
export async function runRecurring(db: DB, hh: string, today = todayIST()) {
  const rules = await db.select().from(s.recurringRules).where(and(eq(s.recurringRules.householdId, hh), isNull(s.recurringRules.deletedAt)));
  let posted = 0;
  for (const r of rules) {
    let next = r.nextRunOn;
    let guard = 0;
    while (r.autoPost && next <= today && (!r.endOn || next <= r.endOn) && guard++ < 24) {
      if (!r.startOn || next >= r.startOn) {
        if (r.fundId) {
          await db.insert(s.fundContributions).values({ id: uid(), householdId: hh, fundId: r.fundId, amountPaise: r.amountPaise, contributedOn: next, source: "chit", recurringId: r.id, paidByUserId: r.userId, reason: r.label });
          await refreshFundSaved(db, hh, r.fundId);
          await db.update(s.funds).set({ chitMonthsPaid: sql`coalesce(${s.funds.chitMonthsPaid}, 0) + 1` }).where(and(eq(s.funds.id, r.fundId), eq(s.funds.kind, "chit")));
        } else if (r.categoryId) {
          await db.insert(s.expenses).values({ id: uid(), householdId: hh, categoryId: r.categoryId, amountPaise: r.amountPaise, spentOn: next, paidByUserId: r.userId, createdByUserId: r.userId, payeeId: r.payeeId, status: "paid", note: r.label, paymentMethod: "auto", isRecurringInstance: true, recurringId: r.id, tags: ["recurring"] });
        }
        posted++;
      }
      next = advance(r, next);
    }
    if (next !== r.nextRunOn) await db.update(s.recurringRules).set({ nextRunOn: next, updatedAt: new Date().toISOString() }).where(eq(s.recurringRules.id, r.id));
    const d = daysBetween(today, next);
    if (r.autoPost && (!r.endOn || next <= r.endOn) && d >= 0 && d <= 2) {
      await insertAlert(db, hh, { type: "EMI_DUE", severity: "info", title: `${r.label} due ${d === 0 ? "today" : `in ${d} day${d > 1 ? "s" : ""}`}`, body: `${formatINR(r.amountPaise)} will auto-post on ${next}.`, dedupeKey: `EMI_DUE:${r.id}:${next}` });
    }
  }
  return { posted };
}

/** Sinking-fund payout: when a linked bill lands, the fund pays it (§5.1). */
export async function sinkingPayout(db: DB, hh: string, expense: { id: string; categoryId: string; amountPaise: number; spentOn: string }) {
  const f = (await db.select().from(s.funds).where(and(eq(s.funds.householdId, hh), eq(s.funds.kind, "sinking"), eq(s.funds.linkedCategoryId, expense.categoryId), eq(s.funds.status, "active"), isNull(s.funds.deletedAt))))[0];
  if (!f || f.savedPaise <= 0) return null;
  const amt = Math.min(f.savedPaise, expense.amountPaise);
  await db.insert(s.fundContributions).values({ id: uid(), householdId: hh, fundId: f.id, amountPaise: -amt, contributedOn: expense.spentOn, source: "payout", reason: `Paid bill ${expense.id}` });
  await refreshFundSaved(db, hh, f.id);
  return { fundId: f.id, amountPaise: amt };
}

/** §4.3 — create the week_reviews row for the week that just ended. Idempotent per week_start. */
export async function runWeekly(db: DB, hh: string, today = todayIST()) {
  const household = (await db.select().from(s.households).where(eq(s.households.id, hh)))[0];
  const thisWeek = startOfWeek(today, household?.weekStart ?? "MON");
  const weekStart = addDays(thisWeek, -7);
  const exists = await db.select({ id: s.weekReviews.id }).from(s.weekReviews).where(and(eq(s.weekReviews.householdId, hh), eq(s.weekReviews.weekStart, weekStart)));
  if (exists[0]) return { created: false, weekStart };
  const month = monthOf(weekStart);
  const ctx = await monthContext(db, hh, month);
  const exp = await expensesBetween(db, hh, weekStart, addDays(weekStart, 6));
  const prev = await db.select({ v: s.weekReviews.variancePaise }).from(s.weekReviews).where(eq(s.weekReviews.householdId, hh)).orderBy(s.weekReviews.weekStart);
  const { statuses } = await evaluateMonthAlerts(db, hh, month);
  const wc = weeklyCheck({
    weekStart,
    allocated: ctx.allocated,
    daysInMonth: daysInMonth(month),
    expenses: exp.map((e) => ({ id: e.id, categoryId: e.categoryId, amountPaise: e.amountPaise, spentOn: e.spentOn })),
    previousVariances: prev.map((p) => p.v),
    closedCategoryIds: statuses.filter((x) => x.state === "closed").map((x) => x.categoryId),
  });
  await db.insert(s.weekReviews).values({
    id: uid(),
    householdId: hh,
    weekStart: wc.weekStart,
    weekEnd: wc.weekEnd,
    plannedPaise: wc.plannedWeek,
    spentPaise: wc.spentWeek,
    variancePaise: wc.variance,
    topCategoryId: wc.topCategoryId,
    details: { streak: wc.streak, biggestExpense: wc.biggestExpense, closedCategoryIds: wc.closedCategoryIds, suggestion: wc.suggestion, topCategorySpent: wc.topCategorySpent },
    status: "pending",
  }).onConflictDoNothing();
  await sendPushToHousehold(db, hh, { title: "Weekly check ready", body: `Spent ${formatINR(wc.spentWeek)} vs plan ${formatINR(wc.plannedWeek)}.`, url: "/" });
  return { created: true, weekStart };
}

/** §5.7 — live goal progress + one off-pace alert past 70% of the month. */
export async function evaluateGoals(db: DB, hh: string, month: Month, asOf: string, close = false) {
  const goals = await db.select().from(s.monthGoals).where(and(eq(s.monthGoals.householdId, hh), eq(s.monthGoals.month, month), isNull(s.monthGoals.deletedAt)));
  if (!goals.length) return [];
  const exp = await expensesBetween(db, hh, firstOfMonth(month), lastOfMonth(month));
  const co = await contributionsBetween(db, hh, firstOfMonth(month), lastOfMonth(month));
  const trailing = new Map<string, number[]>();
  for (let k = 3; k >= 1; k--) {
    const m = addMonths(month, -k);
    const e = await expensesBetween(db, hh, firstOfMonth(m), lastOfMonth(m));
    for (const g of goals) {
      if (!g.categoryId) continue;
      const arr = trailing.get(g.categoryId) ?? [];
      arr.push(e.filter((x) => x.categoryId === g.categoryId).reduce((a, x) => a + x.amountPaise, 0));
      trailing.set(g.categoryId, arr);
    }
  }
  const loggedDays = new Set(exp.map((e) => e.createdAt.slice(0, 10)).concat(exp.map((e) => e.spentOn)));
  const ctx = { month, asOf, expenses: exp, fundContributionsPaise: co.reduce((a, c) => a + c.amountPaise, 0), trailingCategorySpend: trailing, loggedDays };
  const out = [];
  for (const g of goals) {
    const p = evaluateGoal({ id: g.id, type: g.type, targetValue: g.targetValue, categoryId: g.categoryId }, ctx);
    if (close) {
      await db.update(s.monthGoals).set({ status: p.met ? "met" : "missed", resultValue: p.value, evaluatedAt: new Date().toISOString() }).where(eq(s.monthGoals.id, g.id));
    } else if (shouldAlertOffPace(ctx, p)) {
      await insertAlert(db, hh, { type: "MONTH_GOAL_OFF_PACE", severity: "warn", title: "A monthly goal is off pace", body: `Projection says this month's goal will be missed.`, dedupeKey: `MONTH_GOAL_OFF_PACE:${g.id}`, goalId: g.id, payload: { link: "/goals" } });
    }
    out.push({ goal: g, progress: p });
  }
  return out;
}

/** §4.5 — freeze the month, rollover caps, create next month's plan/budgets/goals. Idempotent. */
export async function closeMonth(db: DB, hh: string, month: Month) {
  const ctx = await monthContext(db, hh, month);
  if (ctx.plan?.closedAt) return { closed: false, reason: "already closed" };
  const exp = await expensesBetween(db, hh, firstOfMonth(month), lastOfMonth(month));
  const spent = spendByCanonical(exp, ctx.cats);
  const next = addMonths(month, 1);
  const lines = budgetLines(ctx.budgets, ctx.catById);
  const nextBudgets = await db.select().from(s.budgets).where(and(eq(s.budgets.householdId, hh), eq(s.budgets.month, next)));
  for (const b of lines) {
    const carry = rolloverCarry(b, spent.get(b.categoryId) ?? 0);
    const existing = nextBudgets.find((x) => x.categoryId === b.categoryId);
    if (existing) await db.update(s.budgets).set({ carriedInPaise: carry, updatedAt: new Date().toISOString() }).where(eq(s.budgets.id, existing.id));
    else await db.insert(s.budgets).values({ id: uid(), householdId: hh, month: next, categoryId: b.categoryId, capPaise: b.capPaise, rolloverEnabled: b.rolloverEnabled, carriedInPaise: carry });
  }
  const spentTotal = exp.reduce((a, e) => a + e.amountPaise, 0);
  const goals = await evaluateGoals(db, hh, month, lastOfMonth(month), true);
  const report = { spentTotal, allocated: ctx.allocated, income: ctx.expectedIncome, goals: goals.map((g) => ({ id: g.goal.id, type: g.goal.type, met: g.progress.met, value: g.progress.value })) };
  if (ctx.plan) await db.update(s.monthPlans).set({ closedAt: new Date().toISOString(), report, committedSavingsPaise: ctx.monthPlan.committedSavings, headroomPaise: ctx.monthPlan.headroom }).where(eq(s.monthPlans.id, ctx.plan.id));
  else await db.insert(s.monthPlans).values({ id: uid(), householdId: hh, month, allocatedPaise: ctx.allocated, allocationMode: ctx.mode, closedAt: new Date().toISOString(), report, committedSavingsPaise: ctx.monthPlan.committedSavings, headroomPaise: ctx.monthPlan.headroom });
  // next month's plan: copy of this one, editable
  await db.insert(s.monthPlans).values({ id: uid(), householdId: hh, month: next, allocatedPaise: ctx.plan?.allocatedPaise ?? ctx.allocated, expectedIncomePaise: ctx.plan?.expectedIncomePaise ?? null, allocationMode: ctx.mode }).onConflictDoNothing();
  // carry-forward goals
  const carry = await db.select().from(s.monthGoals).where(and(eq(s.monthGoals.householdId, hh), eq(s.monthGoals.month, month), eq(s.monthGoals.carryForward, true), isNull(s.monthGoals.deletedAt)));
  const already = await db.select().from(s.monthGoals).where(and(eq(s.monthGoals.householdId, hh), eq(s.monthGoals.month, next)));
  for (const g of carry) {
    if (already.some((a) => a.type === g.type && a.categoryId === g.categoryId)) continue;
    await db.insert(s.monthGoals).values({ id: uid(), householdId: hh, month: next, type: g.type, targetValue: g.targetValue, categoryId: g.categoryId, fundId: g.fundId, ownerUserId: g.ownerUserId, carryForward: true });
  }
  const surplus = ctx.expectedIncome === null ? null : ctx.expectedIncome - spentTotal - ctx.monthPlan.committedSavings;
  if (surplus !== null && surplus > 0)
    await insertAlert(db, hh, { type: "MONTH_SURPLUS", severity: "info", title: `${formatINR(surplus)} left from ${month}`, body: "Send it through the funding waterfall?", dedupeKey: `MONTH_SURPLUS:${month}`, payload: { link: "/surplus", amountPaise: surplus } });
  return { closed: true, month, surplus };
}

/** Daily 21:00 nudge if nothing was logged today. */
export async function dailyNudge(db: DB, hh: string, today = todayIST()) {
  const r = await db.select({ n: sql<number>`count(*)` }).from(s.expenses).where(and(eq(s.expenses.householdId, hh), eq(s.expenses.spentOn, today), isNull(s.expenses.deletedAt)));
  if (Number(r[0]?.n ?? 0) > 0) return { nudged: false };
  await sendPushToHousehold(db, hh, { title: "Nothing logged today", body: "Add today's spends to keep the streak going.", url: "/?add=1" });
  return { nudged: true };
}

export async function allHouseholds(db: DB) {
  return (await db.select({ id: s.households.id }).from(s.households)).map((h) => h.id);
}

export async function nightly(db: DB, today = todayIST()) {
  const out = [];
  for (const hh of await allHouseholds(db)) {
    await loadSettings(db, hh);
    const rec = await runRecurring(db, hh, today);
    const al = await evaluateMonthAlerts(db, hh, monthOf(today));
    await evaluateGoals(db, hh, monthOf(today), today);
    // close yesterday's month when today is the 1st
    let closed = null;
    if (today.endsWith("-01")) closed = await closeMonth(db, hh, addMonths(monthOf(today), -1));
    out.push({ hh, posted: rec.posted, alerts: al.fired, closed });
  }
  return out;
}

