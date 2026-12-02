/**
 * SPEC §8.2 — insight cards from the household's own numbers.
 * Every card is an observation + a cited figure + one action. Generic advice is
 * not representable: a card cannot be constructed without a figure.
 */
import { type Month, formatMonth } from "./dates";
import { bps, formatBps, formatINR, mulDiv, type Paise } from "./paise";
import type { MonthSnapshot } from "./compare";

export interface InsightFigure {
  label: string;
  /** exactly one of the two is set */
  paise?: Paise;
  bps?: number;
}

export interface InsightCard {
  id: string;
  rule: string;
  title: string;
  body: string;
  figures: [InsightFigure, ...InsightFigure[]];
  /** rupee impact used for ranking */
  impactPaise: Paise;
  action: { kind: "goal" | "fund" | "review" | "cap"; label: string };
}

export interface InsightInput {
  month: Month;
  /** snapshots oldest → newest, the last one is `month` */
  snapshots: readonly MonthSnapshot[];
  /** keys of snapshot lines that are chit/fund outflows (savings) */
  savingsKeys: ReadonlySet<string>;
  monthlyIncomePaise: Paise | null;
}

function lineAmt(s: MonthSnapshot | undefined, key: string): Paise {
  return s ? s.lines.filter((l) => l.key === key).reduce((a, l) => a + l.amountPaise, 0) : 0;
}

function blockTotal(s: MonthSnapshot | undefined, block: string): Paise {
  return s ? s.lines.filter((l) => l.block === block).reduce((a, l) => a + l.amountPaise, 0) : 0;
}

export function generateInsights(i: InsightInput): InsightCard[] {
  const cards: InsightCard[] = [];
  const cur = i.snapshots[i.snapshots.length - 1];
  const prev = i.snapshots[i.snapshots.length - 2];
  if (!cur) return cards;
  const total = cur.lines.reduce((a, l) => a + l.amountPaise, 0);
  const savings = cur.lines.filter((l) => i.savingsKeys.has(l.key)).reduce((a, l) => a + l.amountPaise, 0);

  // 1. Fund-vs-expense misclassification
  if (savings > 0) {
    const denom = i.monthlyIncomePaise ?? total;
    const rate = bps(savings, denom);
    cards.push({
      id: `misclass:${i.month}`,
      rule: "fund_vs_expense",
      title: "Part of your outflow is savings",
      body: `${formatINR(savings)} of this month's outflow is chit payments — savings, not spend. That is ${formatBps(rate)} of ${i.monthlyIncomePaise ? "income" : "cash out"}.`,
      figures: [{ label: "Chit savings", paise: savings }, { label: "Savings share", bps: rate ?? 0 }],
      impactPaise: savings,
      action: { kind: "review", label: "See cash out vs expense" },
    });
  }

  // 2. Category concentration in the house block (top two lines)
  const house = cur.lines.filter((l) => l.block === "house").sort((a, b) => b.amountPaise - a.amountPaise);
  const houseTotal = blockTotal(cur, "house");
  if (house.length >= 3 && houseTotal > 0) {
    const [a, b] = house as [(typeof house)[0], (typeof house)[0]];
    const share = bps(a.amountPaise + b.amountPaise, houseTotal) ?? 0;
    if (share >= 3_000)
      cards.push({
        id: `concentration:${i.month}`,
        rule: "category_concentration",
        title: "Two lines dominate house spend",
        body: `${a.label} ${formatINR(a.amountPaise)} + ${b.label} ${formatINR(b.amountPaise)} = ${formatBps(share)} of house expenses.`,
        figures: [{ label: `${a.label} + ${b.label}`, paise: a.amountPaise + b.amountPaise }, { label: "Share", bps: share }],
        impactPaise: mulDiv(a.amountPaise + b.amountPaise, 1, 10),
        action: { kind: "goal", label: `Cap ${a.label} this month` },
      });
  }

  // 3. Creeping cost (three months non-decreasing, rising ≥10% overall — below that is "flat", §7.1)
  if (i.snapshots.length >= 3) {
    const [s0, s1] = i.snapshots.slice(-3) as [MonthSnapshot, MonthSnapshot];
    for (const l of cur.lines) {
      if (i.savingsKeys.has(l.key)) continue;
      const a = lineAmt(s0, l.key);
      const b = lineAmt(s1, l.key);
      const c = l.amountPaise;
      if (a > 0 && b >= a && c >= b && (c - a) * 10 >= a && (c - a) * 2 < a) {
        const rise = bps(c - a, a) ?? 0;
        cards.push({
          id: `creeping:${l.key}:${i.month}`,
          rule: "creeping_cost",
          title: `${l.label} is creeping up`,
          body: `${l.label} ${formatINR(a)} → ${formatINR(b)} → ${formatINR(c)}. Up ${formatBps(rise)} over three months.`,
          figures: [{ label: "Rise", paise: c - a }, { label: "Rise %", bps: rise }],
          impactPaise: (c - a) * 12,
          action: { kind: "review", label: `Check ${l.label}` },
        });
      }
    }
  }

  if (prev) {
    for (const p of prev.lines) {
      if (p.block !== "commitment") continue;
      const now = lineAmt(cur, p.key);
      const isSaving = i.savingsKeys.has(p.key);
      // 4. Ended commitment
      if (now === 0 && p.amountPaise > 0) {
        cards.push({
          id: `ended:${p.key}:${i.month}`,
          rule: "ended_commitment",
          title: `${p.label} stopped`,
          body: `${p.label} (${formatINR(p.amountPaise)}/month) ended after ${formatMonth(prev.month)}. That ${formatINR(p.amountPaise)}/month is unallocated — assign it before it is absorbed.`,
          figures: [{ label: "Freed per month", paise: p.amountPaise }],
          impactPaise: p.amountPaise * 12,
          action: { kind: "fund", label: "Route it to a fund" },
        });
      } else if (!isSaving && now < p.amountPaise && p.amountPaise - now >= mulDiv(p.amountPaise, 1, 5)) {
        // 5. Freed commitment (≥ 20% drop)
        const freed = p.amountPaise - now;
        cards.push({
          id: `freed:${p.key}:${i.month}`,
          rule: "freed_commitment",
          title: `${p.label} dropped`,
          body: `${p.label} fell ${formatINR(p.amountPaise)} → ${formatINR(now)}. That ${formatINR(freed)}/month is ${formatINR(freed * 12)} a year.`,
          figures: [{ label: "Freed per month", paise: freed }, { label: "Per year", paise: freed * 12 }],
          impactPaise: freed * 12,
          action: { kind: "fund", label: "Pull a goal forward" },
        });
      }
    }
  }

  // 6. Lumpy month — extras share
  const extra = blockTotal(cur, "extra");
  if (extra > 0 && total > 0) {
    const share = bps(extra, total) ?? 0;
    const perMonth = mulDiv(extra * 3, 1, 12);
    cards.push({
      id: `lumpy:${i.month}`,
      rule: "lumpy_month",
      title: "A lumpy month",
      body: `${formatMonth(i.month)}'s extras were ${formatINR(extra)}, ${formatBps(share)} of the month. Three such months a year = a sinking fund of ${formatINR(perMonth)}/month.`,
      figures: [{ label: "Extras", paise: extra }, { label: "Sinking fund per month", paise: perMonth }],
      impactPaise: extra,
      action: { kind: "fund", label: "Create a sinking fund" },
    });
  }

  // 7. Fixed-cost ratio (needs income)
  if (i.monthlyIncomePaise && i.monthlyIncomePaise > 0) {
    const fixed = blockTotal(cur, "commitment");
    const ratio = bps(fixed, i.monthlyIncomePaise) ?? 0;
    if (ratio > 5_000)
      cards.push({
        id: `fixed:${i.month}`,
        rule: "fixed_cost_ratio",
        title: "Fixed costs are high",
        body: `Commitments of ${formatINR(fixed)} are ${formatBps(ratio)} of income. Above 50% leaves little room for shocks.`,
        figures: [{ label: "Commitments", paise: fixed }, { label: "Of income", bps: ratio }],
        impactPaise: fixed - mulDiv(i.monthlyIncomePaise, 1, 2),
        action: { kind: "review", label: "Review commitments" },
      });
  }

  // 8. Variance of the house block over the last 3 months
  if (i.snapshots.length >= 3) {
    const totals = i.snapshots.slice(-3).map((s) => blockTotal(s, "house"));
    const hi = Math.max(...totals);
    const lo = Math.min(...totals);
    const avg = mulDiv(totals.reduce((a, b) => a + b, 0), 1, totals.length);
    const half = mulDiv(hi - lo, 1, 2);
    if (half > 0)
      cards.push({
        id: `variance:${i.month}`,
        rule: "variance",
        title: "House spend swings month to month",
        body: `House expenses vary ±${formatINR(half)}/month; budget to the 3-month average of ${formatINR(avg)}, not the lowest month (${formatINR(lo)}).`,
        figures: [{ label: "Swing", paise: half }, { label: "3-month average", paise: avg }],
        impactPaise: half,
        action: { kind: "cap", label: "Set house caps to the average" },
      });
  }

  // 9. Duplicate-ish: two related house lines both rose
  if (prev) {
    const rising = house.filter((l) => l.amountPaise > lineAmt(prev, l.key) && lineAmt(prev, l.key) > 0);
    const pair = ["grocer", "veg"];
    const hits = pair.map((w) => rising.find((l) => l.label.toLowerCase().includes(w))).filter((x): x is (typeof rising)[0] => !!x);
    if (hits.length === 2) {
      const rise = hits.reduce((s, l) => s + l.amountPaise - lineAmt(prev, l.key), 0);
      cards.push({
        id: `dup:${i.month}`,
        rule: "duplicate_ish",
        title: "Related lines both rose",
        body: `${hits[0]?.label} and ${hits[1]?.label} both rose this month (together +${formatINR(rise)}) — check whether items were logged twice.`,
        figures: [{ label: "Combined rise", paise: rise }],
        impactPaise: rise,
        action: { kind: "review", label: "Review entries" },
      });
    }
  }

  // rank by rupee impact; at most 3 creeping-cost cards so small drifts don't bury the big ones
  let creeping = 0;
  return cards.sort((a, b) => b.impactPaise - a.impactPaise).filter((c) => c.rule !== "creeping_cost" || ++creeping <= 3);
}

/** Words that would turn education into product advice. Used by tests and the renderer. */
export const BANNED_PRODUCT_TERMS = [/\bbuy\b.*\b(fund|stock|share)s?\b/i, /\b(HDFC|ICICI|SBI|Axis|Nippon|Mirae|Parag Parikh|Kotak|Tata|LIC)\b/i, /\bguaranteed return\b/i];
