import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { body, HttpError, route, uid } from "@/lib/server/http";
import * as s from "@/drizzle/schema";
import { todayIST } from "@/lib/money/dates";
import { refreshFundSaved } from "@/lib/server/data";
import { runWeekly } from "@/lib/server/jobs";

export const GET = route({}, async ({ db, householdId }) =>
  db.select().from(s.weekReviews).where(eq(s.weekReviews.householdId, householdId)).orderBy(desc(s.weekReviews.weekStart)).limit(26),
);

/** Mark reviewed; optionally push the week's surplus into a fund in one tap. */
export const PATCH = route({ write: true }, async ({ db, req, householdId, userId }) => {
  const input = await body(req, z.object({ id: z.string(), note: z.string().max(500).nullish(), pushToFundId: z.string().nullish() }));
  const r = (await db.select().from(s.weekReviews).where(and(eq(s.weekReviews.id, input.id), eq(s.weekReviews.householdId, householdId))))[0];
  if (!r) throw new HttpError(404, "Not found");
  let pushed = 0;
  if (input.pushToFundId && r.variancePaise > 0 && r.status === "pending") {
    const f = (await db.select().from(s.funds).where(and(eq(s.funds.id, input.pushToFundId), eq(s.funds.householdId, householdId), isNull(s.funds.deletedAt))))[0];
    if (!f) throw new HttpError(400, "Unknown fund");
    await db.insert(s.fundContributions).values({ id: uid(), householdId, fundId: f.id, amountPaise: r.variancePaise, contributedOn: todayIST(), source: "surplus", reason: `Week of ${r.weekStart} under plan`, paidByUserId: userId, createdByUserId: userId });
    await refreshFundSaved(db, householdId, f.id);
    pushed = r.variancePaise;
  }
  await db.update(s.weekReviews).set({ status: "done", reviewedAt: new Date().toISOString(), note: input.note ?? null }).where(eq(s.weekReviews.id, r.id));
  return { ok: true, pushed };
});

/** Generate the review now (same as the cron, idempotent) — handy before cron is configured. */
export const POST = route({ write: true }, async ({ db, householdId }) => runWeekly(db, householdId));
