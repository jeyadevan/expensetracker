/** DB handle for scripts and tests (no "server-only" guard). */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import * as schema from "@/drizzle/schema";

export function openDb(url = process.env.TURSO_DATABASE_URL ?? "file:local.db", authToken = process.env.TURSO_AUTH_TOKEN) {
  const client = createClient({ url, authToken: authToken || undefined });
  return { client, db: drizzle(client, { schema }) };
}

export async function migrateDb(db: ReturnType<typeof openDb>["db"]) {
  await migrate(db, { migrationsFolder: "./drizzle/migrations" });
}
