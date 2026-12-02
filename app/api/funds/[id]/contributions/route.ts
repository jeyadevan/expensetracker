import { and, eq, isNull } from "drizzle-orm";
import { body, HttpError, route, uid } from "@/lib/server/http";
import { contributionInput } from "@/lib/schemas";
import * as s from "@/drizzle/schema";
import { todayIST } from "@/lib/money/dates";
import { crossedMilestones, fundMath, raidDelayMonths } from "@/lib/money/funds";
import { formatINR } from "@/lib/money/paise";
import { fundContributionsAll, insertAlert, refreshFundSaved } from "@/lib/server/data";

export const POST = route({ write: true }, async ({ db, req, householdId, params, userId }) => {
  const input = await body(req, contributionInput);
  const f = (await db.select().from(s.funds).where(and(eq(s.funds.id, params.id ?? ""), eq(s.funds.householdId, householdId), isNull(s.funds.deletedAt))))[0];
  if (!f) throw new HttpError(404, "Fund not found");
  const isRaid = input.amountPaise < 0;
  if (isRaid && !input.reason) throw new HttpError(400, "A withdrawal needs a reason");
  if (isRaid && -input.amountPaise > f.savedPaise) throw new HttpError(400, `Only ${formatINR(f.savedPaise)} is saved in ${f.name}`);

  const before = f.savedPaise;
  const contribsBefore = await fundContributionsAll(db, householdId, [f.id]);
  const mathBefore = fundMath({ id: f.id, kind: f.kind, targetPaise: f.targetPaise, targetDate: f.targetDate, savedPaise: before, inflationBps: f.inflationBps }, contribsBefore, todayIST());

  const id = uid();
  await db.insert(s.fundContributions).values({ id, householdId, fundId: f.id, amountPaise: input.amountPaise, contributedOn: input.contributedOn, source: isRaid ? "withdrawal" : input.source, reason: input.reason ?? null, paidByUserId: userId, createdByUserId: userId });
  const after = await refreshFundSaved(db, householdId, f.id);

  if (isRaid) {
    const delay = raidDelayMonths(mathBefore.remaining, -input.amountPaise, mathBefore.actualPm);
    await insertAlert(db, householdId, {
      type: "FUND_WITHDRAWAL",
      severity: "warn",
      title: `${formatINR(-input.amountPaise)} taken from ${f.name}`,
      body: `${input.reason}. ${delay === null ? "ETA unknown at the current pace." : `This delays ${f.name} by about ${delay} month${delay === 1 ? "" : "s"}.`}`,
      dedupeKey: `FUND_WITHDRAWAL:${id}`,
      payload: { fundId: f.id, delay, link: `/fund?id=${f.id}` },
    });
  } else if (f.targetPaise) {
    for (const m of crossedMilestones(f.targetPaise, before, after))
      await insertAlert(db, householdId, { type: "FUND_MILESTONE", severity: "info", title: `${f.name} is ${m}% funded`, body: `${formatINR(after)} of ${formatINR(f.targetPaise)} saved.`, dedupeKey: `FUND_MILESTONE:${f.id}:${m}`, payload: { link: `/fund?id=${f.id}` } });
  }
  return { id, savedPaise: after };
});

/** Preview the ETA cost of a withdrawal before confirming (§10 Tier 2). */
export const GET = route({}, async ({ db, req, householdId, params }) => {
  const amt = Number(req.nextUrl.searchParams.get("withdraw") ?? "0");
  const f = (await db.select().from(s.funds).where(and(eq(s.funds.id, params.id ?? ""), eq(s.funds.householdId, householdId), isNull(s.funds.deletedAt))))[0];
  if (!f) throw new HttpError(404, "Fund not found");
  const c = await fundContributionsAll(db, householdId, [f.id]);
  const m = fundMath({ id: f.id, kind: f.kind, targetPaise: f.targetPaise, targetDate: f.targetDate, savedPaise: f.savedPaise, inflationBps: f.inflationBps }, c, todayIST());
  return { delayMonths: Number.isSafeInteger(amt) && amt > 0 ? raidDelayMonths(m.remaining, amt, m.actualPm) : null, actualPm: m.actualPm };
});
