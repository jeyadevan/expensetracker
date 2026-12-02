import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { body, HttpError, route } from "@/lib/server/http";
import * as s from "@/drizzle/schema";

export const PATCH = route({ owner: true }, async ({ db, req, householdId, params, userId }) => {
  const { role } = await body(req, z.object({ role: z.enum(["owner", "member", "viewer"]) }));
  if (params.id === userId && role !== "owner") throw new HttpError(400, "Transfer ownership before demoting yourself");
  await db
    .update(s.users)
    .set({ role })
    .where(and(eq(s.users.id, params.id ?? ""), eq(s.users.householdId, householdId)));
  return { ok: true };
});

export const DELETE = route({ owner: true }, async ({ db, householdId, params, userId }) => {
  if (params.id === userId) throw new HttpError(400, "The owner cannot remove themselves");
  await db
    .update(s.users)
    .set({ householdId: null, role: "member" })
    .where(and(eq(s.users.id, params.id ?? ""), eq(s.users.householdId, householdId)));
  return { ok: true };
});
