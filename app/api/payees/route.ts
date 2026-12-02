import { and, asc, eq, isNull } from "drizzle-orm";
import { body, HttpError, route, uid } from "@/lib/server/http";
import { payeeInput } from "@/lib/schemas";
import * as s from "@/drizzle/schema";

export const GET = route({}, async ({ db, householdId }) =>
  db
    .select()
    .from(s.payees)
    .where(and(eq(s.payees.householdId, householdId), isNull(s.payees.deletedAt)))
    .orderBy(asc(s.payees.name)),
);

export const POST = route({ write: true }, async ({ db, req, householdId }) => {
  const input = await body(req, payeeInput);
  const id = uid();
  await db.insert(s.payees).values({ id, householdId, ...input });
  return { id };
});

export const DELETE = route({ write: true }, async ({ db, req, householdId }) => {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) throw new HttpError(400, "id required");
  await db
    .update(s.payees)
    .set({ deletedAt: new Date().toISOString() })
    .where(and(eq(s.payees.id, id), eq(s.payees.householdId, householdId)));
  return { ok: true };
});
