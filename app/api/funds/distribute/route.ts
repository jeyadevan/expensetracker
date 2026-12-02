import { body, route, uid } from "@/lib/server/http";
import { distributeInput } from "@/lib/schemas";
import * as s from "@/drizzle/schema";
import { monthOf, todayIST } from "@/lib/money/dates";
import { distribute, describeDistribution, averageMonthly } from "@/lib/money/waterfall";
import { formatINR } from "@/lib/money/paise";
import { fundsWithMath, loadSettings, refreshFundSaved, trailingTotals } from "@/lib/server/data";

/** §5.4 — preview (commit=false) or commit a surplus through the funding waterfall. */
export const POST = route({ write: true }, async ({ db, req, householdId, userId }) => {
  const input = await body(req, distributeInput);
  const today = todayIST();
  const [funds, settings] = await Promise.all([fundsWithMath(db, householdId), loadSettings(db, householdId)]);
  const { totals } = await trailingTotals(db, householdId, monthOf(today), 3);
  const result = distribute(
    input.amountPaise,
    funds.map((f) => ({ id: f.id, name: f.name, kind: f.kind, status: f.status, priority: f.priority, targetPaise: f.targetPaise, targetDate: f.targetDate, savedPaise: f.savedPaise, monthlyCapPaise: f.monthlyCapPaise, contributedThisMonth: Math.max(0, f.contributedThisMonth) })),
    { today, emergencyFundMonths: settings.emergencyFundMonths, avgMonthlyExpensePaise: averageMonthly(totals) },
  );
  if (input.commit) {
    for (const c of result.contributions) {
      await db.insert(s.fundContributions).values({ id: uid(), householdId, fundId: c.fundId, amountPaise: c.amountPaise, contributedOn: today, source: input.source, reason: `Waterfall: ${c.step}`, paidByUserId: userId, createdByUserId: userId });
      await refreshFundSaved(db, householdId, c.fundId);
    }
  }
  return { ...result, summary: describeDistribution(input.amountPaise, result, (p) => formatINR(p)), committed: input.commit, avgMonthlyExpense: averageMonthly(totals) };
});
