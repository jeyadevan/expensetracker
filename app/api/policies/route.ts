import { and, eq, isNull } from "drizzle-orm";
import { body, HttpError, q, route, uid } from "@/lib/server/http";
import { policyInput } from "@/lib/schemas";
import * as s from "@/drizzle/schema";

export const GET = route({}, async ({ db, householdId }) => db.select().from(s.policies).where(and(eq(s.policies.householdId, householdId), isNull(s.policies.deletedAt))));

export const POST = route({ write: true }, async ({ db, req, householdId }) => {
  const input = await body(req, policyInput);
  const id = uid();
  await db.insert(s.policies).values({ id, householdId, ...input });
  return { id };
});

export const PATCH = route({ write: true }, async ({ db, req, householdId }) => {
  const id = q(req, "id");
  if (!id) throw new HttpError(400, "id required");
  const p = await body(req, policyInput.partial());
  await db
    .update(s.policies)
    .set({ ...p, updatedAt: new Date().toISOString() })
    .where(and(eq(s.policies.id, id), eq(s.policies.householdId, householdId)));
  return { ok: true };
});

export const DELETE = route({ write: true }, async ({ db, req, householdId }) => {
  const id = q(req, "id");
  if (!id) throw new HttpError(400, "id required");
  await db
    .update(s.policies)
    .set({ deletedAt: new Date().toISOString() })
    .where(and(eq(s.policies.id, id), eq(s.policies.householdId, householdId)));
  return { ok: true };
});
