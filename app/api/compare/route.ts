import { and, eq } from "drizzle-orm";
import { HttpError, q, route, uid } from "@/lib/server/http";
import * as s from "@/drizzle/schema";
import { addMonths, monthOf, todayIST } from "@/lib/money/dates";
import { averageSnapshot, compareSnapshots, explain } from "@/lib/money/compare";
import { formatINR } from "@/lib/money/paise";
import { loadCategories, loadFunds, monthSnapshot } from "@/lib/server/data";

/**
 * §7 — compare `base` against: prev | yoy | avg3 | avg6 | avg12 | YYYY-MM.
 * Cached in month_comparisons for closed months.
 */
export const GET = route({}, async ({ db, req, householdId }) => {
  const base = q(req, "base") ?? monthOf(todayIST());
  const against = q(req, "against") ?? "prev";
  if (!/^\d{4}-\d{2}$/.test(base)) throw new HttpError(400, "base must be YYYY-MM");
  const [cats, funds] = await Promise.all([loadCategories(db, householdId), loadFunds(db, householdId)]);
  const memo = new Map<string, ReturnType<typeof monthSnapshot>>();
  const snap = (m: string) => {
    if (!memo.has(m)) memo.set(m, monthSnapshot(db, householdId, m, cats, funds));
    return memo.get(m) as ReturnType<typeof monthSnapshot>;
  };

  const baseSnap = await snap(base);
  let cmpSnap;
  let label = against;
  if (against === "prev") cmpSnap = await snap((label = addMonths(base, -1)));
  else if (against === "yoy") cmpSnap = await snap((label = addMonths(base, -12)));
  else if (/^avg(3|6|12)$/.test(against)) {
    const n = Number(against.slice(3));
    const snaps = await Promise.all(Array.from({ length: n }, (_, k) => snap(addMonths(base, -(k + 1)))));
    label = `${n}-month average`;
    cmpSnap = averageSnapshot(snaps, label);
  } else if (/^\d{4}-\d{2}$/.test(against)) cmpSnap = await snap(against);
  else throw new HttpError(400, "against must be prev | yoy | avg3 | avg6 | avg12 | YYYY-MM");

  // trailing history per line (6 months before base) for spike/creeping classification
  const hist = await Promise.all(Array.from({ length: 6 }, (_, k) => snap(addMonths(base, -(6 - k)))));
  const history = new Map<string, number[]>();
  for (const h of hist) {
    const keys = new Set([...baseSnap.lines, ...cmpSnap.lines].map((l) => l.key));
    for (const k of keys) history.set(k, [...(history.get(k) ?? []), h.lines.filter((l) => l.key === k).reduce((a, l) => a + l.amountPaise, 0)]);
  }

  const comparison = compareSnapshots(baseSnap, cmpSnap, { history, compareLabel: label });

  // 12-month sparkline per line
  const spark = await Promise.all(Array.from({ length: 12 }, (_, k) => snap(addMonths(base, -(11 - k)))));
  const sparklines: Record<string, number[]> = {};
  for (const r of comparison.rows) sparklines[r.key] = spark.map((sn) => sn.lines.filter((l) => l.key === r.key).reduce((a, l) => a + l.amountPaise, 0));

  const payload = { ...comparison, sparklines, sentence: explain(comparison, (p) => formatINR(p)) };
  if (base < monthOf(todayIST())) {
    await db.delete(s.monthComparisons).where(and(eq(s.monthComparisons.householdId, householdId), eq(s.monthComparisons.baseMonth, base), eq(s.monthComparisons.compareMonth, against)));
    await db.insert(s.monthComparisons).values({ id: uid(), householdId, baseMonth: base, compareMonth: against, payload: payload as unknown as Record<string, unknown> });
  }
  return payload;
});
