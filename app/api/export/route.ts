import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { q, route } from "@/lib/server/http";
import * as s from "@/drizzle/schema";
import { loadCategories, redactExpense } from "@/lib/server/data";
import { divFloor } from "@/lib/money/paise";

/** 210050 → "2100.50" (integer maths only) */
const rupeesString = (p: number) => `${p < 0 ? "-" : ""}${divFloor(Math.abs(p), 100)}.${String(Math.abs(p) % 100).padStart(2, "0")}`;

const csvCell = (v: unknown) => {
  const t = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/**
 * Full JSON backup (re-importable losslessly), or CSV of expenses for a date range.
 * Amounts stay integer paise in JSON; CSV adds a rupees column for humans.
 */
export const GET = route({}, async ({ db, req, householdId, userId }) => {
  const format = q(req, "format") ?? "json";
  if (format === "csv") {
    const from = q(req, "from") ?? "0000-01-01";
    const to = q(req, "to") ?? "9999-12-31";
    const cats = new Map((await loadCategories(db, householdId)).map((c) => [c.id, c.name]));
    const rows = (await db.select().from(s.expenses).where(and(eq(s.expenses.householdId, householdId), isNull(s.expenses.deletedAt))))
      .filter((e) => e.spentOn >= from && e.spentOn <= to)
      .map((e) => redactExpense(e, userId));
    const header = ["id", "spent_on", "category", "amount_paise", "amount_inr", "status", "payment_method", "split", "note", "tags"];
    const lines = rows.map((e) =>
      [e.id, e.spentOn, cats.get(e.categoryId) ?? e.categoryId, e.amountPaise, rupeesString(e.amountPaise), e.status, e.paymentMethod, e.split, e.note, (e.tags ?? []).join("|")].map(csvCell).join(","),
    );
    return new NextResponse([header.join(","), ...lines].join("\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="paisa-expenses-${from}-${to}.csv"` } });
  }
  const scoped = <T extends { householdId: string }>(rows: T[]) => rows.filter((r) => r.householdId === householdId);
  const data = {
    version: 1,
    exportedAt: new Date().toISOString(),
    categories: await db.select().from(s.categories).where(eq(s.categories.householdId, householdId)),
    payees: await db.select().from(s.payees).where(eq(s.payees.householdId, householdId)),
    funds: await db.select().from(s.funds).where(eq(s.funds.householdId, householdId)),
    fundContributions: await db.select().from(s.fundContributions).where(eq(s.fundContributions.householdId, householdId)),
    expenses: (await db.select().from(s.expenses).where(eq(s.expenses.householdId, householdId))).map((e) => redactExpense(e, userId)),
    incomes: await db.select().from(s.incomes).where(eq(s.incomes.householdId, householdId)),
    budgets: await db.select().from(s.budgets).where(eq(s.budgets.householdId, householdId)),
    monthPlans: await db.select().from(s.monthPlans).where(eq(s.monthPlans.householdId, householdId)),
    recurringRules: await db.select().from(s.recurringRules).where(eq(s.recurringRules.householdId, householdId)),
    monthGoals: await db.select().from(s.monthGoals).where(eq(s.monthGoals.householdId, householdId)),
    policies: scoped(await db.select().from(s.policies).where(eq(s.policies.householdId, householdId))),
  };
  return new NextResponse(JSON.stringify(data, null, 2), { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="paisa-backup-${data.exportedAt.slice(0, 10)}.json"` } });
});
