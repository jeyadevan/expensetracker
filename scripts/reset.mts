import "./env.mts";
import { rmSync, existsSync } from "node:fs";

const url = process.env.TURSO_DATABASE_URL ?? "file:local.db";
if (!url.startsWith("file:")) {
  console.error("db:reset only deletes a local file database. Refusing to touch", url);
  process.exit(1);
}
const path = url.slice("file:".length);
for (const f of [path, `${path}-wal`, `${path}-shm`, `${path}-journal`]) if (existsSync(f)) rmSync(f);
console.log("removed", path, "— run `npm run db:seed` next");
