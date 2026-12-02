import "./env.mts";
import { migrateDb, openDb } from "@/lib/db/standalone";
import { seedHousehold } from "@/lib/seed/seed";
import { households } from "@/drizzle/schema";

const ownerEmail = process.env.SEED_OWNER_EMAIL ?? process.argv[2] ?? "owner@paisa.local";
const { db, client } = openDb();
await migrateDb(db);
const existing = await db.select().from(households).limit(1);
if (existing.length && !process.argv.includes("--force")) {
  console.log("A household already exists — run `npm run db:reset` to start over, or pass --force to add another.");
} else {
  const r = await seedHousehold(db, { ownerEmail });
  console.log(`Seeded household ${r.householdId} for ${ownerEmail} from SPEC Appendix A.`);
}
client.close();
