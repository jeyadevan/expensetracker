import { eq } from "drizzle-orm";
import { body, route } from "@/lib/server/http";
import { settingsPatch } from "@/lib/schemas";
import * as s from "@/drizzle/schema";
import { loadSettings } from "@/lib/server/data";

export const GET = route({}, async ({ db, householdId }) => loadSettings(db, householdId));

export const PATCH = route({ write: true }, async ({ db, req, householdId }) => {
  const { weekStart, householdName, ...p } = await body(req, settingsPatch);
  await loadSettings(db, householdId);
  if (Object.keys(p).length) await db.update(s.settings).set({ ...p, updatedAt: new Date().toISOString() }).where(eq(s.settings.householdId, householdId));
  if (weekStart || householdName)
    await db
      .update(s.households)
      .set({ ...(weekStart ? { weekStart } : {}), ...(householdName ? { name: householdName } : {}), updatedAt: new Date().toISOString() })
      .where(eq(s.households.id, householdId));
  return loadSettings(db, householdId);
});
