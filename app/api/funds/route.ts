import { body, route, uid } from "@/lib/server/http";
import { fundInput } from "@/lib/schemas";
import * as s from "@/drizzle/schema";
import { fundsWithMath } from "@/lib/server/data";
import { horizonOf } from "@/lib/money/ladder";
import { todayIST } from "@/lib/money/dates";

export const GET = route({}, async ({ db, householdId }) => {
  const today = todayIST();
  const funds = await fundsWithMath(db, householdId);
  return funds.map((f) => ({ ...f, horizon: horizonOf(today, f.targetDate), billDueSoon: f.kind === "sinking" && !!f.targetDate && f.math.monthsLeft <= 3 && f.math.remaining > 0 }));
});

export const POST = route({ write: true }, async ({ db, req, householdId }) => {
  const input = await body(req, fundInput);
  const id = uid();
  await db.insert(s.funds).values({ id, householdId, ...input });
  return { id };
});
