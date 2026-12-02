import { and, eq } from "drizzle-orm";
import { body, HttpError, route } from "@/lib/server/http";
import { expensePatch } from "@/lib/schemas";
import * as s from "@/drizzle/schema";
import { monthOf } from "@/lib/money/dates";
import { evaluateMonthAlerts, loadCategories, loadMembers, redactExpense } from "@/lib/server/data";

async function own(db: Parameters<Parameters<typeof route>[1]>[0]["db"], hh: string, id: string) {
  const r = (await db.select().from(s.expenses).where(and(eq(s.expenses.id, id), eq(s.expenses.householdId, hh))))[0];
  if (!r) throw new HttpError(404, "Not found");
  return r;
}

export const GET = route({}, async ({ db, householdId, params, userId }) => redactExpense(await own(db, householdId, params.id ?? ""), userId));

export const PATCH = route({ write: true }, async ({ db, req, householdId, params, userId }) => {
  const cur = await own(db, householdId, params.id ?? "");
  if (cur.isPrivate && cur.createdByUserId !== userId && cur.paidByUserId !== userId) throw new HttpError(403, "Private entry");
  const p = await body(req, expensePatch);
  if (p.categoryId && !(await loadCategories(db, householdId)).some((c) => c.id === p.categoryId)) throw new HttpError(400, "Unknown category");
  if (p.paidByUserId && !(await loadMembers(db, householdId)).some((m) => m.id === p.paidByUserId)) throw new HttpError(400, "paid_by must be a household member");
  const { confirmOverCap: _a, confirmDuplicate: _b, ...patch } = p;
  void _a;
  void _b;
  await db
    .update(s.expenses)
    .set({ ...patch, updatedAt: new Date().toISOString() })
    .where(and(eq(s.expenses.id, cur.id), eq(s.expenses.householdId, householdId)));
  await evaluateMonthAlerts(db, householdId, monthOf(p.spentOn ?? cur.spentOn));
  return own(db, householdId, cur.id);
});

/** Soft delete — restorable via POST ?restore=1 within the undo window. */
export const DELETE = route({ write: true }, async ({ db, householdId, params }) => {
  const cur = await own(db, householdId, params.id ?? "");
  const now = new Date().toISOString();
  await db.update(s.expenses).set({ deletedAt: now, updatedAt: now }).where(and(eq(s.expenses.id, cur.id), eq(s.expenses.householdId, householdId)));
  return { ok: true, deletedAt: now };
});

export const POST = route({ write: true }, async ({ db, householdId, params }) => {
  const cur = await own(db, householdId, params.id ?? "");
  await db.update(s.expenses).set({ deletedAt: null, updatedAt: new Date().toISOString() }).where(and(eq(s.expenses.id, cur.id), eq(s.expenses.householdId, householdId)));
  return { ok: true };
});
