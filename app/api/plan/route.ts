import { route } from "@/lib/server/http";
import { monthOf, todayIST } from "@/lib/money/dates";
import { chitPlan, project } from "@/lib/money/projection";
import { mulDiv } from "@/lib/money/paise";
import { fixedRecurringFor, fundsWithMath, monthContext, trailingTotals } from "@/lib/server/data";

/**
 * §5.8 long-term plan. Returns the projection inputs as well as the baseline,
 * so the What-if panel recomputes live on the client with the same pure function.
 */
export const GET = route({}, async ({ db, householdId }) => {
  const today = todayIST();
  const month = monthOf(today);
  const [ctx, funds] = await Promise.all([monthContext(db, householdId, month), fundsWithMath(db, householdId)]);
  const { totals } = await trailingTotals(db, householdId, month, 3, (x) => ctx.catById.get(x.categoryId)?.block !== "commitment");
  const input = {
    startMonth: month,
    months: 24,
    incomePaise: ctx.expectedIncome,
    commitmentsPaise: fixedRecurringFor(ctx.rules, month),
    variableSpendPaise: totals.length ? mulDiv(totals.reduce((a, b) => a + b, 0), 1, totals.length) : 0,
    funds: funds
      .filter((f) => f.status === "active" && f.kind !== "chit")
      .map((f) => ({ id: f.id, name: f.name, savedPaise: f.savedPaise, targetPaise: f.targetPaise, targetMonth: f.targetDate ? monthOf(f.targetDate) : null, pmPaise: Math.max(0, f.math.actualPm), requiredPmPaise: f.math.requiredPm })),
  };
  // chits are drawn beside the projection, never inside it: goals, what-if and cash stay as they were
  const chits = funds
    .filter((f) => f.status === "active" && f.kind === "chit")
    .map((f) => {
      const c = chitPlan({ savedPaise: f.savedPaise, monthlyPaise: f.chitMonthlyPaise, monthsTotal: f.chitMonthsTotal, startMonth: f.chitStartMonth }, input.startMonth, input.months);
      return { id: f.id, name: f.name, icon: f.icon, savedPaise: f.savedPaise, monthlyPaise: f.chitMonthlyPaise, payoutPaise: f.chitExpectedPayoutPaise, payoutMonth: f.chitPayoutMonth, ...c };
    });
  return {
    input,
    baseline: project(input),
    chits,
    funds: funds.map((f) => ({ id: f.id, name: f.name, kind: f.kind, color: f.color, icon: f.icon, status: f.status, targetDate: f.targetDate, targetPaise: f.targetPaise, savedPaise: f.savedPaise, math: f.math })),
    feasibility: ctx.feasibility,
    monthPlan: ctx.monthPlan,
    expectedIncome: ctx.expectedIncome,
  };
});
