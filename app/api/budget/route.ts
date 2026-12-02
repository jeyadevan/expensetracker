import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { body, q, route, uid } from "@/lib/server/http";
import { budgetPut, monthStr } from "@/lib/schemas";
import * as s from "@/drizzle/schema";
import { addMonths, firstOfMonth, lastOfMonth, monthOf, todayIST } from "@/lib/money/dates";
import { capStatuses } from "@/lib/money/caps";
import { mulDiv } from "@/lib/money/paise";
import { budgetLines, evaluateMonthAlerts, expensesBetween, loadBudgets, monthContext, spendByCanonical, categoryRefs, recentActiveMonths } from "@/lib/server/data";
import { canonicalId } from "@/lib/money/compare";

export const GET = route({}, async ({ db, req, householdId }) => {
  const month = q(req, "month") ?? monthOf(todayIST());
  const ctx = await monthContext(db, householdId, month);
  const exp = await expensesBetween(db, householdId, firstOfMonth(month), lastOfMonth(month));
  const spent = spendByCanonical(exp, ctx.cats);
  const statuses = capStatuses(budgetLines(ctx.budgets, ctx.catById), spent, { warnPct: ctx.settings.warnThreshold, criticalPct: ctx.settings.criticalThreshold });

  // 3-month average per canonical category (over months that have data), for "suggest caps"
  const refs = new Map(categoryRefs(ctx.cats).map((c) => [c.id, c]));
  const months = await recentActiveMonths(db, householdId, month, 3);
  const avg = new Map<string, number>();
  for (const m of months)
    for (const e of await expensesBetween(db, householdId, firstOfMonth(m), lastOfMonth(m))) {
      const k = canonicalId(e.categoryId, refs);
      avg.set(k, (avg.get(k) ?? 0) + e.amountPaise);
    }
  const n = Math.max(months.length, 1);
  return {
    month,
    plan: ctx.plan,
    mode: ctx.mode,
    expectedIncome: ctx.expectedIncome,
    incomeRows: ctx.income.rows,
    monthPlan: ctx.monthPlan,
    allocated: ctx.allocated,
    fixedRecurring: ctx.fixedRecurring,
    feasibility: ctx.feasibility,
    budgets: ctx.budgets,
    statuses,
    // rounded to the whole rupee: a cap suggestion, not an accounting figure
    suggestions: Object.fromEntries([...avg].map(([k, v]) => [k, mulDiv(v, 1, n * 100) * 100])),
    suggestionMonths: months,
  };
});

export const PUT = route({ write: true }, async ({ db, req, householdId, userId }) => {
  const input = await body(req, budgetPut);
  const now = new Date().toISOString();
  const plan = (await db.select().from(s.monthPlans).where(and(eq(s.monthPlans.householdId, householdId), eq(s.monthPlans.month, input.month))))[0];
  const values = { allocationMode: input.allocationMode, allocatedPaise: input.allocatedPaise ?? plan?.allocatedPaise ?? 0, expectedIncomePaise: input.expectedIncomePaise ?? null, updatedAt: now };
  if (plan) await db.update(s.monthPlans).set(values).where(eq(s.monthPlans.id, plan.id));
  else await db.insert(s.monthPlans).values({ id: uid(), householdId, userId, month: input.month, ...values });

  const existing = await loadBudgets(db, householdId, input.month);
  const keep = new Set(input.caps.map((c) => c.categoryId));
  for (const c of input.caps) {
    const e = existing.find((x) => x.categoryId === c.categoryId);
    if (e) await db.update(s.budgets).set({ capPaise: c.capPaise, rolloverEnabled: c.rolloverEnabled, deletedAt: null, updatedAt: now }).where(eq(s.budgets.id, e.id));
    else await db.insert(s.budgets).values({ id: uid(), householdId, userId, month: input.month, categoryId: c.categoryId, capPaise: c.capPaise, rolloverEnabled: c.rolloverEnabled });
  }
  for (const e of existing) if (!keep.has(e.categoryId)) await db.update(s.budgets).set({ deletedAt: now }).where(eq(s.budgets.id, e.id));

  const ctx = await monthContext(db, householdId, input.month);
  await db.update(s.monthPlans).set({ committedSavingsPaise: ctx.monthPlan.committedSavings, headroomPaise: ctx.monthPlan.headroom }).where(and(eq(s.monthPlans.householdId, householdId), eq(s.monthPlans.month, input.month)));
  await evaluateMonthAlerts(db, householdId, input.month);
  return { ok: true };
});

/** Copy last month's plan + caps into `month` (does not overwrite existing caps). */
export const POST = route({ write: true }, async ({ db, req, householdId, userId }) => {
  const { month } = await body(req, z.object({ month: monthStr }));
  const prev = addMonths(month, -1);
  const [pb, cur] = await Promise.all([loadBudgets(db, householdId, prev), loadBudgets(db, householdId, month)]);
  let copied = 0;
  for (const b of pb) {
    if (cur.some((c) => c.categoryId === b.categoryId)) continue;
    await db.insert(s.budgets).values({ id: uid(), householdId, userId, month, categoryId: b.categoryId, capPaise: b.capPaise, rolloverEnabled: b.rolloverEnabled });
    copied++;
  }
  const pp = (await db.select().from(s.monthPlans).where(and(eq(s.monthPlans.householdId, householdId), eq(s.monthPlans.month, prev))))[0];
  if (pp) await db.insert(s.monthPlans).values({ id: uid(), householdId, userId, month, allocatedPaise: pp.allocatedPaise, expectedIncomePaise: pp.expectedIncomePaise, allocationMode: pp.allocationMode }).onConflictDoNothing();
  return { copied };
});
