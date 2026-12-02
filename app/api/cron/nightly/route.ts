import { cronRoute } from "@/lib/server/http";
import { allHouseholds, dailyNudge, nightly } from "@/lib/server/jobs";

/** 00:30 IST: recurring auto-post, authoritative alert evaluation, goal pace, month close on the 1st. */
export const GET = cronRoute(async (db, req) => {
  if (req.nextUrl.searchParams.get("task") === "nudge") {
    const out = [];
    for (const hh of await allHouseholds(db)) out.push({ hh, ...(await dailyNudge(db, hh)) });
    return out;
  }
  return nightly(db);
});
