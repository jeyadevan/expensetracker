/**
 * Seed a household from SPEC Appendix A: three historical months exactly as
 * written (chits as fund contributions, not expenses) plus the A.6 forward state.
 * Unknowns (income, loan terms, goal targets) are left NULL → "not yet entered".
 */
import { eq } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as s from "@/drizzle/schema";
import { addDays, dayOfMonth, daysInMonth, monthOf, todayIST } from "@/lib/money/dates";
import { CATEGORIES, FORWARD_RECURRING, FUNDS, LEDGER, PAYEES } from "./appendix-a";

type DB = LibSQLDatabase<typeof s>;
const uid = () => crypto.randomUUID();
const P = (r: number) => r * 100;

export interface SeedOptions {
  ownerEmail: string;
  ownerName?: string;
  householdName?: string;
  today?: string;
}

function nextRunOn(day: number, today: string, startOn?: string): string {
  const from = startOn && startOn > today ? startOn : today;
  const m = monthOf(from);
  const d = Math.min(day, daysInMonth(m));
  const candidate = `${m}-${String(d).padStart(2, "0")}`;
  if (candidate >= from) return candidate;
  const nm = monthOf(addDays(`${m}-${String(daysInMonth(m)).padStart(2, "0")}`, 1));
  return `${nm}-${String(Math.min(day, daysInMonth(nm))).padStart(2, "0")}`;
}

export async function seedHousehold(db: DB, o: SeedOptions) {
  const today = o.today ?? todayIST();
  const householdId = uid();
  const ownerId = uid();

  await db.insert(s.households).values({ id: householdId, name: o.householdName ?? "Jeyadevan family" });
  const existing = await db.select().from(s.users).where(eq(s.users.email, o.ownerEmail));
  if (existing[0]) {
    await db.update(s.users).set({ householdId, role: "owner", joinedAt: new Date().toISOString() }).where(eq(s.users.id, existing[0].id));
  } else {
    await db.insert(s.users).values({ id: ownerId, householdId, email: o.ownerEmail, name: o.ownerName ?? "Jeyadevan", role: "owner", joinedAt: new Date().toISOString() });
  }
  const owner = existing[0]?.id ?? ownerId;
  await db.insert(s.settings).values({ householdId });

  // categories — canonical first so merged_into_id can reference them
  const catId = new Map<string, string>();
  for (const c of CATEGORIES) catId.set(c.key, uid());
  await db.insert(s.categories).values(
    CATEGORIES.map((c, i) => ({
      id: catId.get(c.key) as string,
      householdId,
      name: c.name,
      icon: c.icon,
      color: c.color,
      kind: c.kind,
      block: c.block,
      mergedIntoId: c.mergedInto ? (catId.get(c.mergedInto) ?? null) : null,
      aliases: c.aliases ?? [],
      isArchived: c.archived ?? false,
      sortOrder: i,
    })),
  );

  const fundId = new Map<string, string>();
  for (const f of FUNDS) fundId.set(f.key, uid());
  await db.insert(s.funds).values(
    FUNDS.map((f) => ({
      id: fundId.get(f.key) as string,
      householdId,
      name: f.name,
      kind: f.kind,
      priority: f.priority,
      icon: f.icon,
      color: f.color,
      status: f.status,
      cadence: f.cadence ?? "one_off",
      chitMonthlyPaise: f.chitMonthly == null ? null : P(f.chitMonthly),
      chitStartMonth: f.chitStartMonth ?? null,
      monthlyCapPaise: f.monthlyCap == null ? null : P(f.monthlyCap),
      linkedCategoryId: f.linkedCategory ? (catId.get(f.linkedCategory) ?? null) : null,
      inflationBps: f.kind === "goal" ? 600 : null,
      note: f.note ?? null,
    })),
  );

  const payeeId = new Map<string, string>();
  for (const p of PAYEES) payeeId.set(p.key, uid());
  await db.insert(s.payees).values(
    PAYEES.map((p) => ({
      id: payeeId.get(p.key) as string,
      householdId,
      name: p.name,
      kind: p.kind,
      defaultCategoryId: p.category ? (catId.get(p.category) ?? null) : null,
      linkedFundId: p.fund ? (fundId.get(p.fund) ?? null) : null,
      isRecurring: p.recurring ?? false,
    })),
  );

  // historical ledger
  const dayFor = { commitment: "05", house: "15", extra: "20" } as const;
  const expenseRows: (typeof s.expenses.$inferInsert)[] = [];
  const contribRows: (typeof s.fundContributions.$inferInsert)[] = [];
  const saved = new Map<string, number>();
  for (const m of LEDGER) {
    for (const block of ["commitment", "house", "extra"] as const) {
      for (const l of m[block]) {
        const date = `${m.month}-${dayFor[block]}`;
        if (l.fund) {
          const fid = fundId.get(l.fund) as string;
          contribRows.push({ id: uid(), householdId, fundId: fid, amountPaise: P(l.amount), contributedOn: date, source: "chit", paidByUserId: owner, createdByUserId: owner, reason: `${l.label} — ledger` });
          saved.set(fid, (saved.get(fid) ?? 0) + P(l.amount));
        } else if (l.category) {
          expenseRows.push({
            id: uid(),
            householdId,
            categoryId: catId.get(l.category) as string,
            amountPaise: P(l.amount),
            spentOn: date,
            paidByUserId: owner,
            createdByUserId: owner,
            payeeId: l.payee ? (payeeId.get(l.payee) ?? null) : null,
            status: l.paid ? "paid" : "planned",
            note: l.label,
            paymentMethod: block === "commitment" ? "netbanking" : "upi",
            tags: ["ledger-import"],
          });
        }
      }
    }
  }
  await db.insert(s.expenses).values(expenseRows);
  await db.insert(s.fundContributions).values(contribRows);
  for (const [fid, amt] of saved) await db.update(s.funds).set({ savedPaise: amt }).where(eq(s.funds.id, fid));
  // chit months paid so far
  const vm = fundId.get("vm_chit") as string;
  await db.update(s.funds).set({ chitMonthsPaid: 3 }).where(eq(s.funds.id, vm));
  await db.update(s.funds).set({ chitMonthsPaid: 1 }).where(eq(s.funds.id, fundId.get("jos_chit") as string));

  // A.6 forward recurring rules
  await db.insert(s.recurringRules).values(
    FORWARD_RECURRING.map((r) => ({
      id: uid(),
      householdId,
      userId: owner,
      label: r.label,
      amountPaise: P(r.amount),
      categoryId: r.category ? (catId.get(r.category) ?? null) : null,
      fundId: r.fund ? (fundId.get(r.fund) ?? null) : null,
      dayOfMonth: r.day,
      cadence: "monthly" as const,
      startOn: r.startOn ?? null,
      endOn: r.endOn ?? null,
      // an ended rule never runs again
      nextRunOn: r.endOn && r.endOn < today ? addDays(r.endOn, 1) : nextRunOn(r.day, today, r.startOn),
      autoPost: true,
    })),
  );

  // A.6 insurance: employer group health only; no term life row on purpose
  await db.insert(s.policies).values({ id: uid(), householdId, kind: "health", isEmployerProvided: true, cadence: "annual", status: "active", note: "Employer group health — ends with the job", insuredUserId: owner });

  return { householdId, ownerId: owner, catId, fundId, payeeId, dayOfMonthToday: dayOfMonth(today) };
}
