import { eq } from "drizzle-orm";
import { z } from "zod";
import { body, route, uid } from "@/lib/server/http";
import * as s from "@/drizzle/schema";

const sub = z.object({ endpoint: z.string().url(), keys: z.object({ p256dh: z.string(), auth: z.string() }) }).passthrough();

export const POST = route({}, async ({ db, req, householdId, userId }) => {
  const subscription = await body(req, sub);
  await db
    .insert(s.pushSubscriptions)
    .values({ id: uid(), householdId, userId, endpoint: subscription.endpoint, subscription })
    .onConflictDoUpdate({ target: s.pushSubscriptions.endpoint, set: { householdId, userId, subscription } });
  return { ok: true };
});

export const DELETE = route({}, async ({ db, req }) => {
  const { endpoint } = await body(req, z.object({ endpoint: z.string() }));
  await db.delete(s.pushSubscriptions).where(eq(s.pushSubscriptions.endpoint, endpoint));
  return { ok: true };
});
