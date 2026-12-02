import { and, desc, eq, isNull } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { body, route, uid } from "@/lib/server/http";
import { inviteInput } from "@/lib/schemas";
import { addDays, todayIST } from "@/lib/money/dates";
import * as s from "@/drizzle/schema";

export const GET = route({ owner: true }, async ({ db, householdId }) =>
  db
    .select()
    .from(s.householdInvites)
    .where(and(eq(s.householdInvites.householdId, householdId), isNull(s.householdInvites.acceptedAt)))
    .orderBy(desc(s.householdInvites.createdAt)),
);

export const POST = route({ owner: true }, async ({ db, req, householdId }) => {
  const input = await body(req, inviteInput);
  const token = randomBytes(24).toString("base64url");
  const row = { id: uid(), householdId, email: input.email?.toLowerCase() ?? null, role: input.role, token, expiresAt: `${addDays(todayIST(), 7)}T23:59:59Z` };
  await db.insert(s.householdInvites).values(row);
  return { ...row, path: `/join?token=${token}` };
});

export const DELETE = route({ owner: true }, async ({ db, req, householdId }) => {
  const id = req.nextUrl.searchParams.get("id") ?? "";
  await db.delete(s.householdInvites).where(and(eq(s.householdInvites.id, id), eq(s.householdInvites.householdId, householdId)));
  return { ok: true };
});
