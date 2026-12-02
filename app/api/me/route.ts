import { route } from "@/lib/server/http";
import { and, eq, isNull, max, min } from "drizzle-orm";
import * as s from "@/drizzle/schema";
import { loadHousehold, loadMembers, loadSettings } from "@/lib/server/data";

export const GET = route({ noHousehold: true }, async ({ db, session }) => {
  if (!session.householdId) return { user: session, household: null, members: [], settings: null };
  const hh = session.householdId;
  const [household, members, settings, range] = await Promise.all([
    loadHousehold(db, hh),
    loadMembers(db, hh),
    loadSettings(db, hh),
    db.select({ first: min(s.expenses.spentOn), last: max(s.expenses.spentOn) }).from(s.expenses).where(and(eq(s.expenses.householdId, hh), isNull(s.expenses.deletedAt))),
  ]);
  return { user: session, household, members, settings, dataRange: { first: range[0]?.first?.slice(0, 7) ?? null, last: range[0]?.last?.slice(0, 7) ?? null } };
});
