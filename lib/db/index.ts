import "server-only";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "@/drizzle/schema";

export type DB = LibSQLDatabase<typeof schema>;

const g = globalThis as unknown as { __paisaClient?: Client; __paisaDb?: DB };

export function getDb(): DB {
  if (!g.__paisaDb) {
    g.__paisaClient = createClient({
      url: process.env.TURSO_DATABASE_URL ?? "file:local.db",
      authToken: process.env.TURSO_AUTH_TOKEN || undefined,
    });
    g.__paisaDb = drizzle(g.__paisaClient, { schema });
  }
  return g.__paisaDb;
}

export { schema };
