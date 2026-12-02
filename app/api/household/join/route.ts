import { eq } from "drizzle-orm";
import { z } from "zod";
import { body, HttpError, route } from "@/lib/server/http";
import * as s from "@/drizzle/schema";

export const POST = route({ noHousehold: true }, async ({ db, req, session }) => {
  const { token } = await body(req, z.object({ token: z.string().min(10) }));
  const inv = (await db.select().from(s.householdInvites).where(eq(s.householdInvites.token, token)))[0];
  if (!inv || inv.acceptedAt) throw new HttpError(404, "Invite not found or already used");
  if (inv.expiresAt < new Date().toISOString()) throw new HttpError(410, "Invite expired");
  if (inv.email && inv.email !== session.email) throw new HttpError(403, `This invite is for ${inv.email}`);
  if (session.householdId && session.householdId !== inv.householdId) throw new HttpError(409, "You already belong to another household");
  await db.update(s.users).set({ householdId: inv.householdId, role: inv.role, joinedAt: new Date().toISOString() }).where(eq(s.users.id, session.userId));
  await db.update(s.householdInvites).set({ acceptedAt: new Date().toISOString() }).where(eq(s.householdInvites.id, inv.id));
  return { householdId: inv.householdId };
});
