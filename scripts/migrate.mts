import "./env.mts";
import { migrateDb, openDb } from "@/lib/db/standalone";

const { db, client } = openDb();
await migrateDb(db);
console.log("migrations applied to", process.env.TURSO_DATABASE_URL ?? "file:local.db");
client.close();
