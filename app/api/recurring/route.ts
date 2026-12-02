import { and, asc, eq, isNull } from "drizzle-orm";
import { body, HttpError, q, route, uid } from "@/lib/server/http";
import { recurringInput } from "@/lib/schemas";
import * as s from "@/drizzle/schema";
import { daysInMonth, monthOf, todayIST } from "@/lib/money/dates";
import { runRecurring } from "@/lib/server/jobs";

function firstRun(day: number, from: string) {
  const m = monthOf(from);
  const d = `${m}-${String(Math.min(day, daysInMonth(m))).padStart(2, "0")}`;
  return d >= from ? d : null;
}

export const GET = route({}, async ({ db, householdId }) =>
  db
    .select()
    .from(s.recurringRules)
    .where(and(eq(s.recurringRules.householdId, householdId), isNull(s.recurringRules.deletedAt)))
    .orderBy(asc(s.recurringRules.dayOfMonth)),
);

export const POST = route({ write: true }, async ({ db, req, householdId, userId }) => {
  const input = await body(req, recurringInput);
  if (!input.categoryId && !input.fundId) throw new HttpError(400, "Pick a category (expense) or a fund (savings/chit)");
  const from = input.startOn && input.startOn > todayIST() ? input.startOn : todayIST();
  let next = firstRun(input.dayOfMonth, from);
  if (!next) {
    const [y, m] = from.split("-").map(Number);
    const nm = `${m === 12 ? (y ?? 0) + 1 : y}-${String(m === 12 ? 1 : (m ?? 0) + 1).padStart(2, "0")}`;
    next = `${nm}-${String(Math.min(input.dayOfMonth, daysInMonth(nm))).padStart(2, "0")}`;
  }
  const id = uid();
  await db.insert(s.recurringRules).values({ id, householdId, userId, ...input, nextRunOn: next });
  return { id, nextRunOn: next };
});

export const PATCH = route({ write: true }, async ({ db, req, householdId }) => {
  const id = q(req, "id");
  if (!id) throw new HttpError(400, "id required");
  const p = await body(req, recurringInput.partial());
  await db
    .update(s.recurringRules)
    .set({ ...p, updatedAt: new Date().toISOString() })
    .where(and(eq(s.recurringRules.id, id), eq(s.recurringRules.householdId, householdId)));
  return { ok: true };
});

export const DELETE = route({ write: true }, async ({ db, req, householdId }) => {
  const id = q(req, "id");
  if (!id) throw new HttpError(400, "id required");
  await db
    .update(s.recurringRules)
    .set({ deletedAt: new Date().toISOString() })
    .where(and(eq(s.recurringRules.id, id), eq(s.recurringRules.householdId, householdId)));
  return { ok: true };
});

/** Post anything due now (same as the nightly cron). */
export const PUT = route({ write: true }, async ({ db, householdId }) => runRecurring(db, householdId));
