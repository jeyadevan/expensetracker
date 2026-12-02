import { and, eq, isNull } from "drizzle-orm";
import { body, HttpError, route } from "@/lib/server/http";
import { fundPatch } from "@/lib/schemas";
import * as s from "@/drizzle/schema";
import { addMonths, monthOf, todayIST } from "@/lib/money/dates";
import { fundMath, chitStatus } from "@/lib/money/funds";
import { downPaymentTradeoff, purchasePlan } from "@/lib/money/emi";
import { horizonOf } from "@/lib/money/ladder";
import { recurringPmByFund } from "@/lib/money/plan";
import { activeRecurring, fundContributionsAll, loadCategories, loadSettings, monthIncome } from "@/lib/server/data";

export const GET = route({}, async ({ db, householdId, params }) => {
  const today = todayIST();
  const f = (await db.select().from(s.funds).where(and(eq(s.funds.id, params.id ?? ""), eq(s.funds.householdId, householdId), isNull(s.funds.deletedAt))))[0];
  if (!f) throw new HttpError(404, "Not found");
  const contributions = await fundContributionsAll(db, householdId, [f.id]);
  const math = fundMath({ id: f.id, kind: f.kind, targetPaise: f.targetPaise, targetDate: f.targetDate, savedPaise: f.savedPaise, inflationBps: f.inflationBps }, contributions, today);

  // required vs actual per month, last 12 months
  const series = [];
  for (let k = 11; k >= 0; k--) {
    const m = addMonths(monthOf(today), -k);
    series.push({ month: m, actual: contributions.filter((c) => monthOf(c.contributedOn) === m).reduce((a, c) => a + c.amountPaise, 0), required: math.requiredPm });
  }

  let purchase = null;
  let tradeoff = null;
  const [settings, rules, cats, income] = await Promise.all([loadSettings(db, householdId), activeRecurring(db, householdId), loadCategories(db, householdId), monthIncome(db, householdId, monthOf(today))]);
  const emiCats = new Set(cats.filter((c) => c.kind === "emi").map((c) => c.id));
  const existingEmi = rules.filter((r) => !r.deletedAt && r.categoryId && emiCats.has(r.categoryId) && (!r.endOn || r.endOn >= today)).reduce((a, r) => a + r.amountPaise, 0);
  if (f.kind === "goal" && f.purchasePricePaise && f.downPaymentBps !== null && f.loanRateBps !== null && f.loanTenureMonths) {
    const base = {
      purchasePricePaise: f.purchasePricePaise,
      downPaymentBps: f.downPaymentBps,
      oneTimeCostsPaise: f.oneTimeCostsPaise ?? 0,
      loanRateBps: f.loanRateBps,
      loanTenureMonths: f.loanTenureMonths,
      expectedIncomePaise: income.total,
      existingEmiPaise: existingEmi,
      maxEmiToIncomePct: settings.maxEmiToIncomePct,
      savingPerMonthPaise: math.actualPm > 0 ? math.actualPm : math.requiredPm,
      savedPaise: f.savedPaise,
    };
    purchase = { ...purchasePlan(base), existingEmi, incomeEntered: income.total !== null };
    tradeoff = downPaymentTradeoff(base, [1000, 1500, 2000, 2500, 3000, 4000, 5000]);
  }

  return {
    fund: f,
    math,
    contributions,
    series,
    purchase,
    tradeoff,
    horizon: horizonOf(today, f.targetDate),
    chit: f.kind === "chit" ? chitStatus(f) : null,
    recurringPm: recurringPmByFund(rules, monthOf(today)).get(f.id) ?? 0,
    context: { incomePaise: income.total, existingEmiPaise: existingEmi, maxEmiToIncomePct: settings.maxEmiToIncomePct },
  };
});

export const PATCH = route({ write: true }, async ({ db, req, householdId, params }) => {
  const p = await body(req, fundPatch);
  // a goal with purchase fields derives its target (§5.6)
  const cur = (await db.select().from(s.funds).where(and(eq(s.funds.id, params.id ?? ""), eq(s.funds.householdId, householdId), isNull(s.funds.deletedAt))))[0];
  if (!cur) throw new HttpError(404, "Not found");
  const merged = { ...cur, ...p };
  let targetPaise = p.targetPaise;
  if (merged.kind === "goal" && merged.purchasePricePaise && merged.downPaymentBps !== null && merged.downPaymentBps !== undefined) {
    targetPaise = purchasePlan({ purchasePricePaise: merged.purchasePricePaise, downPaymentBps: merged.downPaymentBps, oneTimeCostsPaise: merged.oneTimeCostsPaise ?? 0, loanRateBps: merged.loanRateBps ?? 0, loanTenureMonths: merged.loanTenureMonths ?? 0, expectedIncomePaise: null, existingEmiPaise: 0, maxEmiToIncomePct: 40 }).targetPaise;
  }
  await db
    .update(s.funds)
    .set({ ...p, ...(targetPaise !== undefined ? { targetPaise } : {}), updatedAt: new Date().toISOString() })
    .where(and(eq(s.funds.id, cur.id), eq(s.funds.householdId, householdId)));
  return { ok: true };
});

/** Soft-delete the fund, its contributions (so totals stop counting them) and any recurring rule that feeds it. */
export const DELETE = route({ write: true }, async ({ db, householdId, params }) => {
  const f = (await db.select().from(s.funds).where(and(eq(s.funds.id, params.id ?? ""), eq(s.funds.householdId, householdId), isNull(s.funds.deletedAt))))[0];
  if (!f) throw new HttpError(404, "Not found");
  const now = new Date().toISOString();
  await db
    .update(s.recurringRules)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(eq(s.recurringRules.fundId, f.id), eq(s.recurringRules.householdId, householdId), isNull(s.recurringRules.deletedAt)));
  await db
    .update(s.fundContributions)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(eq(s.fundContributions.fundId, f.id), eq(s.fundContributions.householdId, householdId), isNull(s.fundContributions.deletedAt)));
  await db.update(s.funds).set({ deletedAt: now, updatedAt: now, status: "paused" }).where(and(eq(s.funds.id, f.id), eq(s.funds.householdId, householdId)));
  return { ok: true };
});
