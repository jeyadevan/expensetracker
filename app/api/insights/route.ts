import { and, eq, gte, isNull, lte } from "drizzle-orm";
import { z } from "zod";
import { body, q, route, uid } from "@/lib/server/http";
import * as s from "@/drizzle/schema";
import { addDays, addMonths, firstOfMonth, lastOfMonth, monthOf, monthsRange, startOfWeek, todayIST } from "@/lib/money/dates";
import { bps } from "@/lib/money/paise";
import { categoryRefs, loadCategories, loadFunds } from "@/lib/server/data";
import { canonicalId } from "@/lib/money/compare";

/** Aggregates for the Insights charts (§9.9), all computed from rows server-side. */
export const GET = route({}, async ({ db, req, householdId }) => {
  const end = q(req, "month") ?? monthOf(todayIST());
  const start = addMonths(end, -11);
  const months = monthsRange(start, end);
  const [cats, funds, exp, contribs, incomes] = await Promise.all([
    loadCategories(db, householdId),
    loadFunds(db, householdId),
    db.select().from(s.expenses).where(and(eq(s.expenses.householdId, householdId), gte(s.expenses.spentOn, firstOfMonth(start)), lte(s.expenses.spentOn, lastOfMonth(end)), isNull(s.expenses.deletedAt))),
    db.select().from(s.fundContributions).where(and(eq(s.fundContributions.householdId, householdId), gte(s.fundContributions.contributedOn, firstOfMonth(start)), lte(s.fundContributions.contributedOn, lastOfMonth(end)), isNull(s.fundContributions.deletedAt))),
    db.select().from(s.incomes).where(and(eq(s.incomes.householdId, householdId), gte(s.incomes.month, start), lte(s.incomes.month, end), isNull(s.incomes.deletedAt))),
  ]);
  const refs = new Map(categoryRefs(cats).map((c) => [c.id, c]));
  const catById = new Map(cats.map((c) => [c.id, c]));
  void funds;

  const trend = months.map((m) => {
    const e = exp.filter((x) => monthOf(x.spentOn) === m);
    const saved = contribs.filter((c) => monthOf(c.contributedOn) === m && c.amountPaise > 0 && c.source !== "payout").reduce((a, c) => a + c.amountPaise, 0);
    const expense = e.reduce((a, x) => a + x.amountPaise, 0);
    const income = incomes.filter((i) => i.month === m).reduce((a, i) => a + i.amountPaise, 0);
    const byKind = { need: 0, want: 0, emi: 0, giving: 0, support: 0, saving: 0 };
    for (const x of e) byKind[catById.get(x.categoryId)?.kind ?? "need"] += x.amountPaise;
    return { month: m, expense, saved, cashOut: expense + saved, income: income || null, savingsRateBps: income ? bps(saved + Math.max(0, income - expense - saved), income) : null, ...byKind };
  });

  // category totals for the selected month (canonical ids)
  const catTotals = new Map<string, number>();
  for (const x of exp.filter((x) => monthOf(x.spentOn) === end)) {
    const k = canonicalId(x.categoryId, refs);
    catTotals.set(k, (catTotals.get(k) ?? 0) + x.amountPaise);
  }
  const categories = [...catTotals].map(([id, v]) => ({ id, name: catById.get(id)?.name ?? "?", icon: catById.get(id)?.icon ?? "", value: v })).sort((a, b) => b.value - a.value);

  // heatmap: canonical category × month
  const heat: Record<string, Record<string, number>> = {};
  for (const x of exp) {
    const k = canonicalId(x.categoryId, refs);
    heat[k] ??= {};
    const m = monthOf(x.spentOn);
    heat[k][m] = (heat[k][m] ?? 0) + x.amountPaise;
  }

  // week over week (last 8 weeks)
  const thisWeek = startOfWeek(todayIST());
  const weeks = Array.from({ length: 8 }, (_, k) => addDays(thisWeek, -7 * (7 - k))).map((ws) => ({
    week: ws,
    value: exp.filter((x) => x.spentOn >= ws && x.spentOn <= addDays(ws, 6)).reduce((a, x) => a + x.amountPaise, 0),
  }));

  // top notes this month
  const notes = new Map<string, number>();
  for (const x of exp.filter((x) => monthOf(x.spentOn) === end && x.note && !x.isPrivate)) notes.set(x.note as string, (notes.get(x.note as string) ?? 0) + x.amountPaise);
  const topNotes = [...notes].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([note, value]) => ({ note, value }));

  return { months, trend, categories, heat: Object.entries(heat).map(([id, byMonth]) => ({ id, name: catById.get(id)?.name ?? "?", icon: catById.get(id)?.icon ?? "", byMonth })), weeks, topNotes };
});

/** Dismiss / snooze / mark converted an insight card (§8.2). */
export const POST = route({ write: true }, async ({ db, req, householdId }) => {
  const { cardId, state } = await body(req, z.object({ cardId: z.string().min(1).max(200), state: z.enum(["dismissed", "snoozed", "converted"]) }));
  await db
    .insert(s.insightStates)
    .values({ id: uid(), householdId, cardId, state, until: state === "snoozed" ? addDays(todayIST(), 7) : null })
    .onConflictDoUpdate({ target: [s.insightStates.householdId, s.insightStates.cardId], set: { state, until: state === "snoozed" ? addDays(todayIST(), 7) : null } });
  return { ok: true };
});
