import { and, desc, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { body, route } from "@/lib/server/http";
import * as s from "@/drizzle/schema";

export const GET = route({}, async ({ db, householdId, userId }) =>
  db
    .select()
    .from(s.alerts)
    .where(and(eq(s.alerts.householdId, householdId), isNull(s.alerts.dismissedAt), or(isNull(s.alerts.forUserId), eq(s.alerts.forUserId, userId))))
    .orderBy(desc(s.alerts.createdAt))
    .limit(300),
);

/** Mark read / dismiss — single id or "all". Any member may do this; viewers included (it is their inbox). */
export const PATCH = route({}, async ({ db, req, householdId }) => {
  const { id, action } = await body(req, z.object({ id: z.string(), action: z.enum(["read", "dismiss"]) }));
  const now = new Date().toISOString();
  const set = action === "read" ? { readAt: now } : { dismissedAt: now, readAt: now };
  const where = id === "all" ? eq(s.alerts.householdId, householdId) : and(eq(s.alerts.id, id), eq(s.alerts.householdId, householdId));
  await db.update(s.alerts).set(set).where(where);
  return { ok: true };
});
