/**
 * Route-level integration tests against a real (temporary) libSQL database:
 * household isolation, viewer read-only, alert dedupe through the API, and the
 * seeded ledger reproducing Appendix A.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import * as schema from "@/drizzle/schema";
import { migrateDb, openDb } from "@/lib/db/standalone";
import { seedHousehold } from "@/lib/seed/seed";
import type { AppSession } from "./session";

const state = vi.hoisted(() => ({ db: null as unknown, session: null as AppSession | null }));
vi.mock("@/lib/db", () => ({ getDb: () => state.db, schema }));
vi.mock("./session", () => ({ getSession: async () => state.session }));
vi.mock("@/lib/auth", () => ({ auth: async () => null, devLoginEnabled: false, googleEnabled: false }));

const dir = mkdtempSync(join(tmpdir(), "paisa-test-"));
const { db, client } = openDb(`file:${join(dir, "t.db")}`);
let A: Awaited<ReturnType<typeof seedHousehold>>;
let B: Awaited<ReturnType<typeof seedHousehold>>;
let aExpenseId = "";

const as = (s: Partial<AppSession> & { userId: string; householdId: string }) => {
  state.session = { email: `${s.userId}@t`, name: s.userId, role: "owner", hasPin: false, ...s };
};
const req = (method: string, path: string, body?: unknown) => new NextRequest(`http://test${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "content-type": "application/json" } });
const params = (p: Record<string, string>) => ({ params: Promise.resolve(p) });
const NONE = params({});

beforeAll(async () => {
  await migrateDb(db);
  state.db = db;
  A = await seedHousehold(db, { ownerEmail: "a@test", householdName: "A", today: "2026-12-01" });
  B = await seedHousehold(db, { ownerEmail: "b@test", householdName: "B", today: "2026-12-01" });
  aExpenseId = (await db.select().from(schema.expenses).where(eq(schema.expenses.householdId, A.householdId)))[0]?.id ?? "";
});

afterAll(() => {
  client.close();
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    /* Windows may still hold the file handle; the OS temp cleaner will get it */
  }
});

describe("household isolation (SPEC §11, §14.4)", () => {
  it("B cannot read, edit or delete A's expense by id", async () => {
    const r = await import("@/app/api/expenses/[id]/route");
    as({ userId: B.ownerId, householdId: B.householdId });
    expect((await r.GET(req("GET", `/api/expenses/${aExpenseId}`), params({ id: aExpenseId }))).status).toBe(404);
    expect((await r.PATCH(req("PATCH", `/api/expenses/${aExpenseId}`, { amountPaise: 1 }), params({ id: aExpenseId }))).status).toBe(404);
    expect((await r.DELETE(req("DELETE", `/api/expenses/${aExpenseId}`), params({ id: aExpenseId }))).status).toBe(404);
    const row = (await db.select().from(schema.expenses).where(eq(schema.expenses.id, aExpenseId)))[0];
    expect(row?.deletedAt).toBeNull();
  });

  it("B's list never contains A's rows, and B cannot post into A's category", async () => {
    const r = await import("@/app/api/expenses/route");
    as({ userId: B.ownerId, householdId: B.householdId });
    const list = (await (await r.GET(req("GET", "/api/expenses?month=2026-02"), NONE)).json()) as Array<{ householdId: string }>;
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((e) => e.householdId === B.householdId)).toBe(true);
    const aCat = A.catId.get("groceries") as string;
    const res = await r.POST(req("POST", "/api/expenses", { categoryId: aCat, amountPaise: 100, spentOn: "2026-12-01" }), NONE);
    expect(res.status).toBe(400);
  });

  it("a viewer cannot write", async () => {
    const r = await import("@/app/api/expenses/route");
    as({ userId: A.ownerId, householdId: A.householdId, role: "viewer" });
    const res = await r.POST(req("POST", "/api/expenses", { categoryId: A.catId.get("groceries"), amountPaise: 100, spentOn: "2026-12-01" }), NONE);
    expect(res.status).toBe(403);
  });

  it("unauthenticated requests are rejected", async () => {
    const r = await import("@/app/api/dashboard/route");
    state.session = null;
    expect((await r.GET(req("GET", "/api/dashboard"), NONE)).status).toBe(401);
  });
});

describe("seeded ledger through the API", () => {
  it("dashboard reproduces Appendix A.5 for February", async () => {
    const r = await import("@/app/api/dashboard/route");
    as({ userId: A.ownerId, householdId: A.householdId });
    const d = await (await r.GET(req("GET", "/api/dashboard?month=2026-02"), NONE)).json();
    expect(d.position.cashOut).toBe(15_445_000);
    expect(d.position.expense).toBe(10_545_000);
    expect(d.position.chitSavings).toBe(4_900_000);
  });

  it("compare Feb→Mar sums to −₹46,750 with fruits+snacks merged", async () => {
    const r = await import("@/app/api/compare/route");
    as({ userId: A.ownerId, householdId: A.householdId });
    const c = await (await r.GET(req("GET", "/api/compare?base=2026-03&against=2026-02"), NONE)).json();
    expect(c.totalDelta).toBe(-4_675_000);
    expect(c.waterfall.reduce((s: number, w: { delta: number }) => s + w.delta, 0)).toBe(-4_675_000);
    expect(c.rows.find((x: { key: string }) => x.key.endsWith(A.catId.get("fruits") as string))).toBeUndefined();
  });

  it("protection gap: employer-only health and no term life", async () => {
    const r = await import("@/app/api/surplus/route");
    as({ userId: A.ownerId, householdId: A.householdId });
    const v = await (await r.GET(req("GET", "/api/surplus?month=2026-04"), NONE)).json();
    const codes = v.protection.map((p: { code: string }) => p.code);
    expect(codes).toContain("NO_TERM_LIFE");
    expect(codes).toContain("EMPLOYER_ONLY_HEALTH");
    expect(v.ladder.rungs[0].key).toBe("protection");
    expect(v.disclaimer).toMatch(/Not investment advice/);
  });
});

describe("cap alerts through the API (SPEC §4.2)", () => {
  it("80% fires one warn, 100% one critical, then nothing; closed category needs a confirm", async () => {
    as({ userId: A.ownerId, householdId: A.householdId });
    const budget = await import("@/app/api/budget/route");
    const exp = await import("@/app/api/expenses/route");
    const cat = A.catId.get("eating_out") as string;
    expect((await budget.PUT(req("PUT", "/api/budget", { month: "2027-01", allocationMode: "spend_first", allocatedPaise: 1_000_000, caps: [{ categoryId: cat, capPaise: 100_000, rolloverEnabled: false }] }), NONE)).status).toBe(200);
    const post = async (amt: number, extra: Record<string, unknown> = {}) => exp.POST(req("POST", "/api/expenses", { categoryId: cat, amountPaise: amt, spentOn: "2027-01-10", confirmDuplicate: true, ...extra }), NONE);
    const alerts = async () => (await db.select().from(schema.alerts).where(eq(schema.alerts.householdId, A.householdId))).filter((a) => a.categoryId === cat);

    expect((await post(50_000)).status).toBe(200);
    expect(await alerts()).toHaveLength(0);
    expect((await post(30_000)).status).toBe(200); // 80%
    expect((await alerts()).map((a) => a.type)).toEqual(["CATEGORY_NEAR_CAP"]);
    expect((await post(10_000)).status).toBe(200); // 90% — nothing new
    expect(await alerts()).toHaveLength(1);
    const over = await post(20_000); // 110% → crosses 100%; allowed (not yet closed) and tagged
    expect(over.status).toBe(200);
    expect((await over.json()).expense.tags).toContain("over_cap");
    expect((await alerts()).map((a) => a.type).sort()).toEqual(["CATEGORY_CAP_REACHED", "CATEGORY_NEAR_CAP"]);
    const blocked = await post(5_000); // closed → needs confirm tap
    expect(blocked.status).toBe(409);
    expect((await blocked.json()).code).toBe("OVER_CAP");
    expect((await post(5_000, { confirmOverCap: true })).status).toBe(200);
    expect(await alerts()).toHaveLength(2);
  });

  it("duplicate guard asks before logging the same amount twice in 10 minutes", async () => {
    as({ userId: A.ownerId, householdId: A.householdId });
    const exp = await import("@/app/api/expenses/route");
    const body = { categoryId: A.catId.get("milk"), amountPaise: 4_200, spentOn: "2027-01-11" };
    expect((await exp.POST(req("POST", "/api/expenses", body), NONE)).status).toBe(200);
    const dup = await exp.POST(req("POST", "/api/expenses", body), NONE);
    expect(dup.status).toBe(409);
    expect((await dup.json()).code).toBe("DUPLICATE");
  });

  it("offline replays with the same client id are idempotent", async () => {
    as({ userId: A.ownerId, householdId: A.householdId });
    const exp = await import("@/app/api/expenses/route");
    const body = { id: "client-generated-1", categoryId: A.catId.get("egg"), amountPaise: 9_900, spentOn: "2027-01-12" };
    expect((await exp.POST(req("POST", "/api/expenses", body), NONE)).status).toBe(200);
    const again = await exp.POST(req("POST", "/api/expenses", body), NONE);
    expect((await again.json()).replay).toBe(true);
    expect((await db.select().from(schema.expenses).where(eq(schema.expenses.id, "client-generated-1"))).length).toBe(1);
  });
});

describe("recurring auto-post (SPEC §10)", () => {
  it("posts due rules once, chits as fund contributions, and is idempotent", async () => {
    const { runRecurring } = await import("./jobs");
    const before = await db.select().from(schema.fundContributions).where(eq(schema.fundContributions.householdId, B.householdId));
    const r1 = await runRecurring(db as never, B.householdId, "2026-12-06");
    expect(r1.posted).toBe(6); // rent, church, petrol, medical (1st) + VM chit, loan EMI (5th)
    const r2 = await runRecurring(db as never, B.householdId, "2026-12-06");
    expect(r2.posted).toBe(0);
    const after = await db.select().from(schema.fundContributions).where(eq(schema.fundContributions.householdId, B.householdId));
    expect(after.length - before.length).toBe(1);
    const chit = after.find((c) => c.source === "chit" && c.contributedOn === "2026-12-05");
    expect(chit?.amountPaise).toBe(2_420_000);
    const rajeev = await db.select().from(schema.expenses).where(eq(schema.expenses.note, "Family support — Rajeev"));
    expect(rajeev).toHaveLength(0); // ended in April
  });
});

describe("deleting a fund", () => {
  it("A cannot delete B's fund; B's delete hides the fund, its contributions and its recurring rule", async () => {
    const r = await import("@/app/api/funds/[id]/route");
    const { runRecurring } = await import("./jobs");
    const chit = (await db.select().from(schema.funds).where(eq(schema.funds.householdId, B.householdId))).find((f) => f.name === "VM Chit");
    expect(chit).toBeDefined();
    const id = chit?.id as string;

    as({ userId: A.ownerId, householdId: A.householdId });
    expect((await r.DELETE(req("DELETE", `/api/funds/${id}`), params({ id }))).status).toBe(404);

    as({ userId: B.ownerId, householdId: B.householdId, role: "viewer" });
    expect((await r.DELETE(req("DELETE", `/api/funds/${id}`), params({ id }))).status).toBe(403);

    as({ userId: B.ownerId, householdId: B.householdId });
    expect((await r.DELETE(req("DELETE", `/api/funds/${id}`), params({ id }))).status).toBe(200);
    expect((await r.GET(req("GET", `/api/funds/${id}`), params({ id }))).status).toBe(404);
    expect((await r.DELETE(req("DELETE", `/api/funds/${id}`), params({ id }))).status).toBe(404);

    const contribs = await db.select().from(schema.fundContributions).where(eq(schema.fundContributions.fundId, id));
    expect(contribs.length).toBeGreaterThan(0);
    expect(contribs.every((c) => c.deletedAt !== null)).toBe(true);
    const rules = await db.select().from(schema.recurringRules).where(eq(schema.recurringRules.fundId, id));
    expect(rules.every((x) => x.deletedAt !== null)).toBe(true);

    await runRecurring(db as never, B.householdId, "2027-01-06"); // next chit date passes: nothing new into the deleted fund
    const live = (await db.select().from(schema.fundContributions).where(eq(schema.fundContributions.fundId, id))).filter((c) => c.deletedAt === null);
    expect(live).toHaveLength(0);
  });
});
