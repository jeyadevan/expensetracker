import { and, desc, eq, isNull } from "drizzle-orm";
import { body, HttpError, q, route, uid } from "@/lib/server/http";
import { incomeInput } from "@/lib/schemas";
import * as s from "@/drizzle/schema";
import { loadMembers } from "@/lib/server/data";

export const GET = route({}, async ({ db, req, householdId }) => {
  const month = q(req, "month");
  const where = [eq(s.incomes.householdId, householdId), isNull(s.incomes.deletedAt)];
  if (month) where.push(eq(s.incomes.month, month));
  return db.select().from(s.incomes).where(and(...where)).orderBy(desc(s.incomes.month));
});

export const POST = route({ write: true }, async ({ db, req, householdId, userId }) => {
  const input = await body(req, incomeInput);
  const who = input.userId ?? userId;
  if (!(await loadMembers(db, householdId)).some((m) => m.id === who)) throw new HttpError(400, "Earner must be a household member");
  const id = uid();
  await db.insert(s.incomes).values({ id, householdId, ...input, userId: who });
  return { id };
});

export const DELETE = route({ write: true }, async ({ db, req, householdId }) => {
  const id = q(req, "id");
  if (!id) throw new HttpError(400, "id required");
  await db
    .update(s.incomes)
    .set({ deletedAt: new Date().toISOString() })
    .where(and(eq(s.incomes.id, id), eq(s.incomes.householdId, householdId)));
  return { ok: true };
});
