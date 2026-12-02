import { and, eq, gt } from "drizzle-orm";
import { q, route } from "@/lib/server/http";
import * as s from "@/drizzle/schema";
import { loadMembers, redactExpense } from "@/lib/server/data";

/**
 * §6.4 cursor sync. Returns rows changed since `since` (updated_at), tombstones
 * included (deleted_at set). Last-write-wins per row on the client.
 */
export const GET = route({}, async ({ db, req, householdId, userId }) => {
  const since = q(req, "since") ?? "1970-01-01T00:00:00.000Z";
  const serverTime = new Date().toISOString();
  const [expenses, contributions, categories, funds, members] = await Promise.all([
    db.select().from(s.expenses).where(and(eq(s.expenses.householdId, householdId), gt(s.expenses.updatedAt, since))).limit(1000),
    db.select().from(s.fundContributions).where(and(eq(s.fundContributions.householdId, householdId), gt(s.fundContributions.updatedAt, since))).limit(1000),
    db.select().from(s.categories).where(and(eq(s.categories.householdId, householdId), gt(s.categories.updatedAt, since))),
    db.select().from(s.funds).where(and(eq(s.funds.householdId, householdId), gt(s.funds.updatedAt, since))),
    loadMembers(db, householdId),
  ]);
  const name = new Map(members.map((m) => [m.id, m.name]));
  const others = expenses
    .filter((e) => e.createdByUserId && e.createdByUserId !== userId && !e.deletedAt && e.createdAt > since)
    .map((e) => ({ id: e.id, amountPaise: e.amountPaise, categoryId: e.categoryId, byName: e.isPrivate ? "Someone" : (name.get(e.createdByUserId ?? "") ?? "Someone"), createdAt: e.createdAt, isPrivate: e.isPrivate }));
  return {
    serverTime,
    expenses: expenses.map((e) => redactExpense(e, userId)),
    contributions,
    categories,
    funds,
    /** for the "added by Priya, 4 min ago" toast */
    othersAdded: others,
  };
});
