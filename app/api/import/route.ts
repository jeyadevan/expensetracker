import { z } from "zod";
import { body, route } from "@/lib/server/http";
import * as s from "@/drizzle/schema";

const row = z.record(z.string(), z.unknown());
const backup = z.object({
  version: z.literal(1),
  categories: z.array(row),
  payees: z.array(row),
  funds: z.array(row),
  fundContributions: z.array(row),
  expenses: z.array(row),
  incomes: z.array(row),
  budgets: z.array(row),
  monthPlans: z.array(row),
  recurringRules: z.array(row),
  monthGoals: z.array(row),
  policies: z.array(row),
});

/**
 * Restore a JSON backup into THIS household. Rows keep their ids, so re-importing
 * the same file is idempotent (existing ids are skipped). household_id is always
 * rewritten to the session's household — never trusted from the file.
 */
export const POST = route({ owner: true }, async ({ db, req, householdId }) => {
  const data = await body(req, backup);
  const tables = [
    ["categories", s.categories],
    ["funds", s.funds],
    ["payees", s.payees],
    ["recurringRules", s.recurringRules],
    ["expenses", s.expenses],
    ["fundContributions", s.fundContributions],
    ["incomes", s.incomes],
    ["budgets", s.budgets],
    ["monthPlans", s.monthPlans],
    ["monthGoals", s.monthGoals],
    ["policies", s.policies],
  ] as const;
  const counts: Record<string, number> = {};
  for (const [key, table] of tables) {
    const rows = data[key].map((r) => ({ ...r, householdId }));
    let n = 0;
    for (const r of rows) {
      // drizzle validates column names; unknown keys are ignored by the insert builder
      const res = await db
        .insert(table)
        .values(r as never)
        .onConflictDoNothing()
        .returning();
      n += res.length;
    }
    counts[key] = n;
  }
  return { imported: counts };
});
