import { and, asc, eq, isNull } from "drizzle-orm";
import { body, HttpError, q, route, uid } from "@/lib/server/http";
import { goalInput } from "@/lib/schemas";
import * as s from "@/drizzle/schema";
import { lastOfMonth, monthOf, monthsBetween, todayIST } from "@/lib/money/dates";
import { goalStreak } from "@/lib/money/goals";
import { evaluateGoals } from "@/lib/server/jobs";

export const GET = route({}, async ({ db, req, householdId }) => {
  const today = todayIST();
  const month = q(req, "month") ?? monthOf(today);
  const asOf = monthsBetween(month, monthOf(today)) > 0 ? lastOfMonth(month) : today;
  const live = await evaluateGoals(db, householdId, month, asOf);
  const history = await db
    .select()
    .from(s.monthGoals)
    .where(and(eq(s.monthGoals.householdId, householdId), isNull(s.monthGoals.deletedAt)))
    .orderBy(asc(s.monthGoals.month));
  // streak per (type, category)
  const groups = new Map<string, Array<"met" | "missed" | "active">>();
  for (const g of history) {
    const k = `${g.type}:${g.categoryId ?? ""}`;
    groups.set(k, [...(groups.get(k) ?? []), g.status]);
  }
  return {
    month,
    goals: live.map((x) => ({ ...x.goal, progress: x.progress, streak: goalStreak(groups.get(`${x.goal.type}:${x.goal.categoryId ?? ""}`) ?? []) })),
    history: history.map((h) => ({ id: h.id, month: h.month, type: h.type, categoryId: h.categoryId, status: h.status, resultValue: h.resultValue, targetValue: h.targetValue })),
  };
});

export const POST = route({ write: true }, async ({ db, req, householdId }) => {
  const input = await body(req, goalInput);
  if ((input.type === "cap_category" || input.type === "reduce_vs_avg") && !input.categoryId) throw new HttpError(400, "Pick a category for this goal");
  const id = uid();
  await db.insert(s.monthGoals).values({ id, householdId, ...input });
  return { id };
});

export const PATCH = route({ write: true }, async ({ db, req, householdId }) => {
  const id = q(req, "id") ?? "";
  const p = await body(req, goalInput.partial());
  await db
    .update(s.monthGoals)
    .set({ ...p, updatedAt: new Date().toISOString() })
    .where(and(eq(s.monthGoals.id, id), eq(s.monthGoals.householdId, householdId)));
  return { ok: true };
});

export const DELETE = route({ write: true }, async ({ db, req, householdId }) => {
  const id = q(req, "id") ?? "";
  await db
    .update(s.monthGoals)
    .set({ deletedAt: new Date().toISOString() })
    .where(and(eq(s.monthGoals.id, id), eq(s.monthGoals.householdId, householdId)));
  return { ok: true };
});
