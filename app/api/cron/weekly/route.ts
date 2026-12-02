import { cronRoute } from "@/lib/server/http";
import { allHouseholds, runWeekly } from "@/lib/server/jobs";

/** Sunday 08:00 IST (02:30 UTC): create each household's week_reviews row. Idempotent per week_start. */
export const GET = cronRoute(async (db) => {
  const out = [];
  for (const hh of await allHouseholds(db)) out.push({ hh, ...(await runWeekly(db, hh)) });
  return out;
});
