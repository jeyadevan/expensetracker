import { eq } from "drizzle-orm";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { body, HttpError, route } from "@/lib/server/http";
import { pinInput } from "@/lib/schemas";
import * as s from "@/drizzle/schema";

function hash(pin: string, salt = randomBytes(16).toString("hex")) {
  return `${salt}:${scryptSync(pin, salt, 32).toString("hex")}`;
}

/** Set or change the PIN. */
export const PUT = route({ noHousehold: true }, async ({ db, req, userId }) => {
  const { pin } = await body(req, pinInput);
  await db.update(s.users).set({ pinHash: hash(pin), updatedAt: new Date().toISOString() }).where(eq(s.users.id, userId));
  return { ok: true };
});

/** Verify the PIN on resume. */
export const POST = route({ noHousehold: true }, async ({ db, req, userId }) => {
  const { pin } = await body(req, pinInput);
  const u = (await db.select({ h: s.users.pinHash }).from(s.users).where(eq(s.users.id, userId)))[0];
  if (!u?.h) return { ok: true, noPin: true };
  const [salt, expected] = u.h.split(":");
  const got = scryptSync(pin, salt ?? "", 32);
  const ok = !!expected && timingSafeEqual(got, Buffer.from(expected, "hex"));
  if (!ok) throw new HttpError(401, "Wrong PIN");
  return { ok: true };
});

export const DELETE = route({ noHousehold: true }, async ({ db, userId }) => {
  await db.update(s.users).set({ pinHash: null }).where(eq(s.users.id, userId));
  return { ok: true };
});
