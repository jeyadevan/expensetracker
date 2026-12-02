import { eq } from "drizzle-orm";
import { body, HttpError, route, uid } from "@/lib/server/http";
import { householdCreate } from "@/lib/schemas";
import { seedHousehold } from "@/lib/seed/seed";
import { CATEGORIES } from "@/lib/seed/appendix-a";
import * as s from "@/drizzle/schema";

/** Onboarding: create a household — blank with the SPEC §3 seed categories, or from the Appendix A ledger. */
export const POST = route({ noHousehold: true }, async ({ db, req, session }) => {
  if (session.householdId) throw new HttpError(409, "You already belong to a household");
  const input = await body(req, householdCreate);
  if (input.seed === "appendix") {
    const r = await seedHousehold(db, { ownerEmail: session.email, ownerName: session.name, householdName: input.name });
    return { householdId: r.householdId };
  }
  const householdId = uid();
  await db.insert(s.households).values({ id: householdId, name: input.name });
  await db.insert(s.settings).values({ householdId });
  await db.update(s.users).set({ householdId, role: "owner", joinedAt: new Date().toISOString() }).where(eq(s.users.id, session.userId));
  const seedNames = ["Groceries", "Vegetables", "Water", "Medicines", "Petrol", "Mobile Recharge", "EMIs", "Eating Out", "Travel", "Misc"];
  await db.insert(s.categories).values(
    seedNames.map((n, i) => {
      const c = CATEGORIES.find((x) => x.name === n);
      return { id: uid(), householdId, name: n, icon: c?.icon ?? "🧾", color: c?.color ?? "#64748b", kind: c?.kind ?? "need", block: c?.block ?? "house", sortOrder: i };
    }),
  );
  await db.insert(s.funds).values([
    { id: uid(), householdId, name: "Emergency Fund", kind: "emergency", priority: 1, icon: "🛟", color: "#0ea5e9" },
    { id: uid(), householdId, name: "Car", kind: "goal", priority: 2, icon: "🚗", color: "#6366f1", inflationBps: 600 },
    { id: uid(), householdId, name: "House", kind: "goal", priority: 3, icon: "🏡", color: "#22c55e", inflationBps: 600 },
  ]);
  return { householdId };
});
