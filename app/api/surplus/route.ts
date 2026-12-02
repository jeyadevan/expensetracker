import { and, eq, isNull } from "drizzle-orm";
import { q, route } from "@/lib/server/http";
import * as s from "@/drizzle/schema";
import { firstOfMonth, lastOfMonth, monthOf, todayIST } from "@/lib/money/dates";
import { surplusLadder, protectionGap, DISCLAIMER } from "@/lib/money/ladder";
import { generateInsights } from "@/lib/money/insights";
import { householdPosition } from "@/lib/money/household";
import { averageMonthly } from "@/lib/money/waterfall";
import { mulDiv } from "@/lib/money/paise";
import { contributionsBetween, expensesBetween, fundsWithMath, loadSettings, monthContext, snapshotsEnding, trailingTotals } from "@/lib/server/data";

/** §8 — surplus ladder, insight cards and the inputs for the projection. Education + arithmetic only. */
export const GET = route({}, async ({ db, req, householdId }) => {
  const today = todayIST();
  const month = q(req, "month") ?? monthOf(today);
  const [ctx, funds, settings, policies, states] = await Promise.all([
    monthContext(db, householdId, month),
    fundsWithMath(db, householdId),
    loadSettings(db, householdId),
    db.select().from(s.policies).where(and(eq(s.policies.householdId, householdId), isNull(s.policies.deletedAt))),
    db.select().from(s.insightStates).where(eq(s.insightStates.householdId, householdId)),
  ]);
  const [exp, contribs] = await Promise.all([expensesBetween(db, householdId, firstOfMonth(month), lastOfMonth(month)), contributionsBetween(db, householdId, firstOfMonth(month), lastOfMonth(month))]);
  const chit = new Set(funds.filter((f) => f.kind === "chit").map((f) => f.id));
  const position = householdPosition(
    ctx.income.rows.map((r) => ({ userId: r.userId ?? "", amountPaise: r.amountPaise })),
    exp.map((e) => ({ amountPaise: e.amountPaise, block: ctx.catById.get(e.categoryId)?.block ?? ("house" as const), paidByUserId: e.paidByUserId, split: e.split })),
    contribs.filter((c) => c.amountPaise > 0 && c.source !== "payout").map((c) => ({ amountPaise: c.amountPaise, isChit: chit.has(c.fundId) })),
  );

  // average monthly outflow (true expense) over the 3 most recent months that have data
  const { totals, months: avgMonths } = await trailingTotals(db, householdId, month, 3);
  const avgOutflow = averageMonthly(totals);
  const emergency = funds.find((f) => f.kind === "emergency");
  const annualIncome = ctx.expectedIncome === null ? null : ctx.expectedIncome * 12;

  const policyRefs = policies.map((p) => ({ kind: p.kind, coverPaise: p.coverPaise, isEmployerProvided: p.isEmployerProvided, renewalOn: p.renewalOn, linkedFundId: p.linkedFundId, status: p.status }));
  const ladder = surplusLadder({
    today,
    surplusPaise: position.surplus ?? 0,
    policies: policyRefs,
    annualIncomePaise: annualIncome,
    emergency: emergency ? { savedPaise: emergency.savedPaise, months: settings.emergencyFundMonths, avgMonthlyOutflowPaise: avgOutflow } : null,
    loan: { balancePaise: settings.loanBalancePaise, rateBps: settings.loanRateBps },
    sinkingShortfalls: funds.filter((f) => f.kind === "sinking" && f.status === "active" && f.targetPaise && f.math.remaining > 0).map((f) => ({ name: f.name, shortPaise: f.math.remaining })),
    goals: funds.filter((f) => f.kind === "goal" && f.status === "active").map((f) => ({ name: f.name, targetDate: f.targetDate, remainingPaise: f.targetPaise === null ? 0 : f.math.remaining })),
    chits: funds.filter((f) => f.kind === "chit" && f.status !== "done").map((f) => ({ name: f.name, payoutMonth: f.chitPayoutMonth, expectedPayoutPaise: f.chitExpectedPayoutPaise })),
  });

  const snaps = await snapshotsEnding(db, householdId, month, 3);
  const savingsKeys = new Set(funds.map((f) => `fund:${f.id}`));
  const hidden = new Set(states.filter((x) => x.state !== "snoozed" || (x.until ?? "") > today).map((x) => x.cardId));
  const insights = generateInsights({ month, snapshots: snaps.filter((sn) => sn.lines.length > 0), savingsKeys, monthlyIncomePaise: ctx.expectedIncome }).filter((c) => !hidden.has(c.id));

  return {
    month,
    position,
    ladder,
    protection: protectionGap(policyRefs, annualIncome, today),
    insights,
    avgOutflow,
    avgMonths,
    emergencyTarget: settings.emergencyFundMonths * avgOutflow,
    trailingVariable: mulDiv(totals.reduce((a, b) => a + b, 0), 1, 3),
    disclaimer: DISCLAIMER,
  };
});
