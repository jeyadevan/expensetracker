import { and, eq, isNull, sql } from "drizzle-orm";
import { body, HttpError, route } from "@/lib/server/http";
import { categoryInput } from "@/lib/schemas";
import * as s from "@/drizzle/schema";

export const PATCH = route({ write: true }, async ({ db, req, householdId, params }) => {
  const p = await body(req, categoryInput.partial());
  const now = new Date().toISOString();
  const r = await db
    .update(s.categories)
    .set({ ...p, updatedAt: now })
    .where(and(eq(s.categories.id, params.id ?? ""), eq(s.categories.householdId, householdId)))
    .returning({ id: s.categories.id });
  if (!r[0]) throw new HttpError(404, "Not found");
  return { ok: true };
});

/** Archive (soft) — a category with history is never destroyed. */
export const DELETE = route({ write: true }, async ({ db, householdId, params }) => {
  const used = await db
    .select({ n: sql<number>`count(*)` })
    .from(s.expenses)
    .where(and(eq(s.expenses.categoryId, params.id ?? ""), eq(s.expenses.householdId, householdId), isNull(s.expenses.deletedAt)));
  const now = new Date().toISOString();
  if (Number(used[0]?.n ?? 0) > 0) {
    await db.update(s.categories).set({ isArchived: true, updatedAt: now }).where(and(eq(s.categories.id, params.id ?? ""), eq(s.categories.householdId, householdId)));
    return { ok: true, archived: true };
  }
  await db.update(s.categories).set({ deletedAt: now, updatedAt: now }).where(and(eq(s.categories.id, params.id ?? ""), eq(s.categories.householdId, householdId)));
  return { ok: true, deleted: true };
});
