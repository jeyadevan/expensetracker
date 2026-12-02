// Windows: vitest loads two copies of its runner when the cwd's drive letter is
// lowercase (c:\ vs C:\) — "Cannot read properties of undefined (reading 'config')".
// Normalise the drive letter, then run vitest.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const cwd = process.cwd().replace(/^[a-z]:/, (d) => d.toUpperCase());
const pkg = createRequire(join(cwd, "package.json")).resolve("vitest/package.json");
const bin = join(dirname(pkg), "vitest.mjs");
const r = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], { cwd, stdio: "inherit" });
process.exit(r.status ?? 1);
