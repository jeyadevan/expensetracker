/**
 * Auth.js v5 — Google provider, JWT sessions (no adapter table needed).
 * A "Dev sign-in" credentials provider exists only when AUTH_DEV_LOGIN=1 and
 * NODE_ENV !== "production", so the app can run locally before Google OAuth is set up.
 */
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { eq } from "drizzle-orm";
import type { Provider } from "next-auth/providers";
import { getDb, schema } from "@/lib/db";

export const devLoginEnabled = process.env.AUTH_DEV_LOGIN === "1" && process.env.NODE_ENV !== "production";
export const googleEnabled = !!(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

const providers: Provider[] = [];
if (googleEnabled) providers.push(Google);
if (devLoginEnabled)
  providers.push(
    Credentials({
      id: "dev",
      name: "Dev sign-in",
      credentials: { email: { label: "Email", type: "email" }, name: { label: "Name", type: "text" } },
      authorize(c) {
        const email = typeof c?.email === "string" && c.email.includes("@") ? c.email.toLowerCase() : null;
        if (!email) return null;
        const name = typeof c?.name === "string" && c.name ? c.name : email.split("@")[0] ?? "Dev";
        return { id: email, email, name };
      },
    }),
  );

const COLORS = ["#6366f1", "#ec4899", "#14b8a6", "#f59e0b", "#0ea5e9", "#84cc16"];

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 30 },
  pages: { signIn: "/login" },
  trustHost: true,
  callbacks: {
    async signIn({ user }) {
      if (!user.email) return false;
      const db = getDb();
      const email = user.email.toLowerCase();
      const found = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
      if (!found[0]) {
        await db.insert(schema.users).values({
          id: crypto.randomUUID(),
          email,
          name: user.name ?? email.split("@")[0] ?? "Me",
          avatarColor: COLORS[email.length % COLORS.length] ?? "#6366f1",
          role: "member",
        });
      }
      return true;
    },
    jwt({ token, user }) {
      if (user?.email) token.email = user.email.toLowerCase();
      return token;
    },
    session({ session, token }) {
      if (token.email && session.user) session.user.email = token.email;
      return session;
    },
  },
});
