/**
 * SPEC §12.0 rule 3 — every server read of "who is this" goes through getSession().
 * Release 1: Auth.js cookie. Release 2 adds a Bearer-token branch here
 * (POST /api/auth/mobile issues it) without touching any route.
 */
import "server-only";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { getDb, schema } from "@/lib/db";

export interface AppSession {
  userId: string;
  email: string;
  name: string;
  householdId: string | null;
  role: "owner" | "member" | "viewer";
  hasPin: boolean;
}

export async function getSession(): Promise<AppSession | null> {
  const s = await auth();
  const email = s?.user?.email?.toLowerCase();
  if (!email) return null;
  const rows = await getDb().select().from(schema.users).where(eq(schema.users.email, email));
  const u = rows[0];
  if (!u) return null;
  return { userId: u.id, email: u.email, name: u.name, householdId: u.householdId, role: u.role, hasPin: !!u.pinHash };
}
