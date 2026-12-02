/** Household-scoped loaders and the server-authoritative evaluations built on lib/money. */
import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import type { DB } from "@/lib/db";
import * as s from "@/drizzle/schema";
import { addMonths, firstOfMonth, lastOfMonth, monthOf, monthsRange, todayIST, type Month } from "@/lib/money/dates";
import { buildSnapshot, canonicalId, type CategoryRef, type MonthSnapshot } from "@/lib/money/compare";
import { capStatuses, evaluateCapAlerts, type BudgetLine } from "@/lib/money/caps";
import { fundMath } from "@/lib/money/funds";
import { feasibility, monthPlan, recurringMonthlyPaise, recurringPmByFund, type PlanCap, type PlanFund } from "@/lib/money/plan";
import { formatINR, formatBps } from "@/lib/money/paise";
import { uid } from "./http";

export async function loadSettings(db: DB, hh: string) {
  const r = await db.select().from(s.settings).where(eq(s.settings.householdId, hh));
  if (r[0]) return r[0];
  await db.insert(s.settings).values({ householdId: hh }).onConflictDoNothing();
  return (await db.select().from(s.settings).where(eq(s.settings.householdId, hh)))[0] as s.Settings;
}

export async function loadHousehold(db: DB, hh: string) {
  return (await db.select().from(s.households).where(eq(s.households.id, hh)))[0] ?? null;
}

export async function loadMembers(db: DB, hh: string) {
  return db
    .select({ id: s.users.id, name: s.users.name, email: s.users.email, role: s.users.role, avatarColor: s.users.avatarColor, joinedAt: s.users.joinedAt })
    .from(s.users)
    .where(eq(s.users.householdId, hh))
    .orderBy(asc(s.users.joinedAt));
}

export async function loadCategories(db: DB, hh: string) {
  return db.select().from(s.categories).where(and(eq(s.categories.householdId, hh), isNull(s.categories.deletedAt))).orderBy(asc(s.categories.sortOrder), asc(s.categories.name));
}

export function categoryRefs(cats: readonly s.Category[]): CategoryRef[] {
  return cats.map((c) => ({ id: c.id, name: c.name, block: c.block, mergedIntoId: c.mergedIntoId }));
}

export async function expensesBetween(db: DB, hh: string, from: string, to: string) {
  return db
    .select()
    .from(s.expenses)
    .where(and(eq(s.expenses.householdId, hh), gte(s.expenses.spentOn, from), lte(s.expenses.spentOn, to), isNull(s.expenses.deletedAt)))
    .orderBy(desc(s.expenses.spentOn), desc(s.expenses.createdAt));
}

export async function contributionsBetween(db: DB, hh: string, from: string, to: string) {
  return db
    .select()
    .from(s.fundContributions)
    .where(and(eq(s.fundContributions.householdId, hh), gte(s.fundContributions.contributedOn, from), lte(s.fundContributions.contributedOn, to), isNull(s.fundContributions.deletedAt)));
}

export async function loadFunds(db: DB, hh: string) {
  return db.select().from(s.funds).where(and(eq(s.funds.householdId, hh), isNull(s.funds.deletedAt))).orderBy(asc(s.funds.priority), asc(s.funds.name));
}

export async function fundContributionsAll(db: DB, hh: string, fundIds?: string[]) {
  const where = [eq(s.fundContributions.householdId, hh), isNull(s.fundContributions.deletedAt)];
  if (fundIds) where.push(inArray(s.fundContributions.fundId, fundIds));
  return db.select().from(s.fundContributions).where(and(...where)).orderBy(desc(s.fundContributions.contributedOn));
}

/** Redact private lines for everyone except the person who logged/paid them (§6.1). */
export function redactExpense<T extends { isPrivate: boolean; createdByUserId: string | null; paidByUserId: string | null; note: string | null; payeeId: string | null }>(e: T, viewer: string): T {
  if (!e.isPrivate || e.createdByUserId === viewer || e.paidByUserId === viewer) return e;
  return { ...e, note: "Private", payeeId: null };
}

/** Recompute a fund's denormalised saved_paise from its contributions. */
export async function refreshFundSaved(db: DB, hh: string, fundId: string) {
  const r = await db
    .select({ total: sql<number>`coalesce(sum(${s.fundContributions.amountPaise}), 0)` })
    .from(s.fundContributions)
    .where(and(eq(s.fundContributions.householdId, hh), eq(s.fundContributions.fundId, fundId), isNull(s.fundContributions.deletedAt)));
  const total = Number(r[0]?.total ?? 0);
  await db.update(s.funds).set({ savedPaise: total, updatedAt: new Date().toISOString() }).where(and(eq(s.funds.id, fundId), eq(s.funds.householdId, hh)));
  return total;
}

export async function monthSnapshot(db: DB, hh: string, month: Month, cats?: s.Category[], funds?: s.Fund[]): Promise<MonthSnapshot> {
  const [ex, co, c, f] = await Promise.all([
    expensesBetween(db, hh, firstOfMonth(month), lastOfMonth(month)),
    contributionsBetween(db, hh, firstOfMonth(month), lastOfMonth(month)),
    cats ? Promise.resolve(cats) : loadCategories(db, hh),
    funds ? Promise.resolve(funds) : loadFunds(db, hh),
  ]);
  const fname = new Map(f.map((x) => [x.id, x.name]));
  return buildSnapshot(
    month,
    ex.map((e) => ({ categoryId: e.categoryId, amountPaise: e.amountPaise })),
    categoryRefs(c),
    co.filter((x) => x.amountPaise > 0).map((x) => ({ fundId: x.fundId, name: fname.get(x.fundId) ?? "Fund", amountPaise: x.amountPaise })),
  );
}

export async function monthIncome(db: DB, hh: string, month: Month) {
  const rows = await db.select().from(s.incomes).where(and(eq(s.incomes.householdId, hh), eq(s.incomes.month, month), isNull(s.incomes.deletedAt)));
  return { rows, total: rows.length ? rows.reduce((a, r) => a + r.amountPaise, 0) : null };
}

export async function loadPlanRow(db: DB, hh: string, month: Month) {
  return (await db.select().from(s.monthPlans).where(and(eq(s.monthPlans.householdId, hh), eq(s.monthPlans.month, month))))[0] ?? null;
}

export async function loadBudgets(db: DB, hh: string, month: Month) {
  return db.select().from(s.budgets).where(and(eq(s.budgets.householdId, hh), eq(s.budgets.month, month), isNull(s.budgets.deletedAt)));
}

export async function activeRecurring(db: DB, hh: string) {
  return db.select().from(s.recurringRules).where(and(eq(s.recurringRules.householdId, hh), isNull(s.recurringRules.deletedAt)));
}

/** Σ recurring expense rules active in the month (fund rules are savings: planFunds counts them in committed savings). */
export function fixedRecurringFor(rules: readonly s.RecurringRule[], month: Month) {
  return rules.filter((r) => !r.fundId).reduce((a, r) => a + recurringMonthlyPaise(r, month), 0);
}

export function planFunds(funds: readonly s.Fund[], rules: readonly s.RecurringRule[] = [], month?: Month): PlanFund[] {
  const byFund = month ? recurringPmByFund(rules, month) : new Map<string, number>();
  return funds.map((f) => ({
    recurringPmPaise: byFund.get(f.id) ?? 0,
    id: f.id,
    name: f.name,
    kind: f.kind,
    status: f.status,
    priority: f.priority,
    targetPaise: f.targetPaise,
    targetDate: f.targetDate,
    savedPaise: f.savedPaise,
    monthlyCapPaise: f.monthlyCapPaise,
    chitMonthlyPaise: f.chitMonthlyPaise,
  }));
}

/** Everything the month plan, dashboard and feasibility need, computed once. */
export async function monthContext(db: DB, hh: string, month: Month) {
  const today = todayIST();
  const [settingsRow, cats, funds, plan, budgets, rules, income] = await Promise.all([
    loadSettings(db, hh),
    loadCategories(db, hh),
    loadFunds(db, hh),
    loadPlanRow(db, hh, month),
    loadBudgets(db, hh, month),
    activeRecurring(db, hh),
    monthIncome(db, hh, month),
  ]);
  const expectedIncome = plan?.expectedIncomePaise ?? income.total;
  const catById = new Map(cats.map((c) => [c.id, c]));
  const caps: PlanCap[] = budgets.map((b) => ({ categoryId: b.categoryId, name: catById.get(b.categoryId)?.name ?? "?", kind: catById.get(b.categoryId)?.kind ?? "need", capPaise: b.capPaise }));
  const fixedRecurring = fixedRecurringFor(rules, month);
  const mode = plan?.allocationMode ?? "savings_first";
  const planInput = { today: month === monthOf(today) ? today : firstOfMonth(month), expectedIncomePaise: expectedIncome ?? 0, funds: planFunds(funds, rules, month), fixedRecurringPaise: fixedRecurring, caps, mode, manualAllocatedPaise: plan?.allocatedPaise ?? 0 };
  const mp = monthPlan(planInput);
  const feas = expectedIncome === null ? null : feasibility(planInput);
  // savings_first with no income → nothing derivable; fall back to Σ caps
  const allocated = mode === "spend_first" ? (plan?.allocatedPaise ?? 0) : expectedIncome === null ? mp.capsTotal : mp.allocated;
  return { today, settings: settingsRow, cats, catById, funds, plan, budgets, rules, income, expectedIncome, caps, fixedRecurring, mode, monthPlan: mp, feasibility: feas, allocated };
}

export function budgetLines(budgets: readonly s.Budget[], catById: ReadonlyMap<string, s.Category>): BudgetLine[] {
  return budgets.map((b) => ({ categoryId: b.categoryId, capPaise: b.capPaise, rolloverEnabled: b.rolloverEnabled, carriedInPaise: b.carriedInPaise, warnPct: catById.get(b.categoryId)?.warnPct, criticalPct: catById.get(b.categoryId)?.criticalPct }));
}

/** Shared spend per canonical category (personal lines stay out of caps, §6.1). */
export function spendByCanonical(exp: ReadonlyArray<{ categoryId: string; amountPaise: number; split: string }>, cats: readonly s.Category[]) {
  const refs = new Map(categoryRefs(cats).map((c) => [c.id, c]));
  const m = new Map<string, number>();
  for (const e of exp) {
    if (e.split === "personal") continue;
    const k = canonicalId(e.categoryId, refs);
    m.set(k, (m.get(k) ?? 0) + e.amountPaise);
  }
  return m;
}

export async function insertAlert(db: DB, hh: string, a: { type: string; severity: "info" | "warn" | "critical"; title: string; body: string; dedupeKey: string; payload?: Record<string, unknown>; categoryId?: string | null; goalId?: string | null; forUserId?: string | null }) {
  const r = await db
    .insert(s.alerts)
    .values({ id: uid(), householdId: hh, ...a, payload: a.payload ?? null })
    .onConflictDoNothing({ target: [s.alerts.householdId, s.alerts.dedupeKey] })
    .returning({ id: s.alerts.id });
  return r.length > 0;
}

/** Server-authoritative evaluation for a month: cap alerts + plan feasibility. Idempotent via dedupe_key. */
export async function evaluateMonthAlerts(db: DB, hh: string, month: Month) {
  const ctx = await monthContext(db, hh, month);
  const exp = await expensesBetween(db, hh, firstOfMonth(month), lastOfMonth(month));
  const spent = spendByCanonical(exp, ctx.cats);
  const statuses = capStatuses(budgetLines(ctx.budgets, ctx.catById), spent, { warnPct: ctx.settings.warnThreshold, criticalPct: ctx.settings.criticalThreshold });
  const existing = new Set((await db.select({ k: s.alerts.dedupeKey }).from(s.alerts).where(eq(s.alerts.householdId, hh))).map((r) => r.k));
  let fired = 0;
  for (const a of evaluateCapAlerts(statuses, month, existing)) {
    const name = ctx.catById.get(a.categoryId)?.name ?? "Category";
    const ok = await insertAlert(db, hh, {
      type: a.type,
      severity: a.severity,
      title: a.type === "CATEGORY_CAP_REACHED" ? `${name} cap reached` : `${name} at ${a.threshold}% of cap`,
      body: `${formatINR(a.spent)} of ${formatINR(a.effectiveCap)} (${formatBps(a.usedBps)}) spent this month.${a.type === "CATEGORY_CAP_REACHED" ? " New entries need a confirm tap." : ""}`,
      dedupeKey: a.dedupeKey,
      categoryId: a.categoryId,
      payload: { month, usedBps: a.usedBps, link: `/expenses?category=${a.categoryId}&month=${month}` },
    });
    if (ok) fired++;
  }
  if (ctx.feasibility?.alert) {
    const f = ctx.feasibility;
    const ok = await insertAlert(db, hh, {
      type: f.alert!.type,
      severity: f.alert!.severity,
      title: f.status === "infeasible" ? `Plan is short by ${formatINR(f.gap)}` : `Plan is tight — ${formatINR(f.headroom)} headroom`,
      body: f.fixes
        .map((x) =>
          x.kind === "push_date"
            ? `Push ${x.fundName} by ${x.months ?? "—"} months (saves ${formatINR(x.savesPm)}/mo)`
            : x.kind === "reduce_target"
              ? `Reduce ${x.fundName} target by ${formatINR(x.reduceBy)}`
              : `Cut ${x.name} by ${formatINR(x.cutBy)}`,
        )
        .join(" · ") || "Raise income or lower commitments.",
      dedupeKey: `${f.alert!.type}:${month}`,
      payload: { month, gap: f.gap, link: "/plan" },
    });
    if (ok) fired++;
  }
  return { fired, statuses };
}

/** Trailing complete months' snapshots (oldest first), ending with `month`. */
export async function snapshotsEnding(db: DB, hh: string, month: Month, count: number) {
  const [cats, funds] = await Promise.all([loadCategories(db, hh), loadFunds(db, hh)]);
  const months = monthsRange(addMonths(month, -(count - 1)), month);
  return Promise.all(months.map((m) => monthSnapshot(db, hh, m, cats, funds)));
}

/**
 * The most recent `n` months before `before` that actually have expenses (newest first).
 * Trailing averages use these, so months before the ledger began don't count as ₹0.
 */
export async function recentActiveMonths(db: DB, hh: string, before: Month, n = 3): Promise<Month[]> {
  const rows = await db
    .selectDistinct({ m: sql<string>`substr(${s.expenses.spentOn}, 1, 7)` })
    .from(s.expenses)
    .where(and(eq(s.expenses.householdId, hh), lte(s.expenses.spentOn, lastOfMonth(addMonths(before, -1))), isNull(s.expenses.deletedAt)))
    .orderBy(desc(sql`substr(${s.expenses.spentOn}, 1, 7)`))
    .limit(n);
  return rows.map((r) => r.m);
}

/** Σ expenses per active month (optionally filtered), for trailing averages. */
export async function trailingTotals(db: DB, hh: string, before: Month, n = 3, filter?: (e: s.Expense) => boolean) {
  const months = await recentActiveMonths(db, hh, before, n);
  const totals: number[] = [];
  for (const m of months) {
    const e = await expensesBetween(db, hh, firstOfMonth(m), lastOfMonth(m));
    totals.push((filter ? e.filter(filter) : e).reduce((a, x) => a + x.amountPaise, 0));
  }
  return { months, totals };
}

/** Funds + per-fund math, ready for screens. */
export async function fundsWithMath(db: DB, hh: string) {
  const today = todayIST();
  const funds = await loadFunds(db, hh);
  const contribs = await fundContributionsAll(db, hh);
  const cm = monthOf(today);
  return funds.map((f) => {
    const mine = contribs.filter((c) => c.fundId === f.id);
    const math = fundMath({ id: f.id, kind: f.kind, targetPaise: f.targetPaise, targetDate: f.targetDate, savedPaise: f.savedPaise, inflationBps: f.inflationBps }, mine, today);
    const thisMonth = mine.filter((c) => monthOf(c.contributedOn) === cm).reduce((a, c) => a + c.amountPaise, 0);
    return { ...f, math, contributedThisMonth: thisMonth, contributionCount: mine.length };
  });
}
