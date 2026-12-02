import { existsSync, rmSync } from "node:fs";
import { migrateDb, openDb } from "../lib/db/standalone";
import { seedHousehold } from "../lib/seed/seed";

export default async function globalSetup() {
  for (const f of ["e2e.db", "e2e.db-wal", "e2e.db-shm"]) if (existsSync(f)) rmSync(f);
  const { db, client } = openDb("file:e2e.db");
  await migrateDb(db);
  await seedHousehold(db, { ownerEmail: "owner@paisa.local" });
  client.close();
}
