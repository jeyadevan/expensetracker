import { z } from "zod";
import { body, route } from "@/lib/server/http";
import { monthStr } from "@/lib/schemas";
import { closeMonth } from "@/lib/server/jobs";

/** Manually close a month (the nightly cron does this on the 1st). Owner only. */
export const POST = route({ owner: true }, async ({ db, req, householdId }) => {
  const { month } = await body(req, z.object({ month: monthStr }));
  return closeMonth(db, householdId, month);
});
