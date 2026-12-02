/**
 * SPEC §8.1 — surplus ladder. Education and arithmetic only: no product is
 * named, no return is promised. Every rung cites the household's own figures,
 * and missing inputs show as "not yet entered" — never a guess.
 */
import { daysBetween, monthsBetween, type ISODate } from "./dates";
import { formatBps, formatINR, mulDiv, type Paise } from "./paise";
import { emergencyTarget } from "./waterfall";

export const DISCLAIMER = "Not investment advice — figures are illustrative. For anything large, consult a SEBI-registered investment adviser.";

export type Horizon = "lt1" | "1to3" | "3to5" | "5plus";

export const HORIZON_GUIDE: Record<Horizon, { label: string; characteristic: string; category: string }> = {
  lt1: { label: "< 1 year", characteristic: "Capital safety, instant access", category: "Sweep-in FD, liquid/overnight funds" },
  "1to3": { label: "1–3 years", characteristic: "Low volatility", category: "Short-duration debt, RD, FD" },
  "3to5": { label: "3–5 years", characteristic: "Moderate growth, some volatility tolerable", category: "Hybrid / balanced categories" },
  "5plus": { label: "5+ years", characteristic: "Growth, volatility survivable", category: "Diversified equity index funds via SIP" },
};

export function horizonOf(today: ISODate, targetDate: ISODate | null): Horizon | null {
  if (!targetDate) return null;
  const m = monthsBetween(today, targetDate);
  if (m < 12) return "lt1";
  if (m < 36) return "1to3";
  if (m < 60) return "3to5";
  return "5plus";
}

export interface Policy {
  kind: "term_life" | "health" | "personal_accident" | "critical_illness" | "vehicle" | "other";
  coverPaise: Paise | null;
  isEmployerProvided: boolean;
  renewalOn: ISODate | null;
  linkedFundId: string | null;
  status: "active" | "lapsed" | "planned";
}

export interface ProtectionFinding {
  code: "NO_TERM_LIFE" | "TERM_COVER_LOW" | "EMPLOYER_ONLY_HEALTH" | "NO_HEALTH" | "RENEWAL_UNFUNDED" | "INCOME_NOT_ENTERED";
  text: string;
  figurePaise?: Paise;
}

export function protectionGap(policies: readonly Policy[], annualIncomePaise: Paise | null, today: ISODate): ProtectionFinding[] {
  const out: ProtectionFinding[] = [];
  const active = policies.filter((p) => p.status === "active");
  const term = active.filter((p) => p.kind === "term_life");
  const termCover = term.reduce((s, p) => s + (p.coverPaise ?? 0), 0);
  if (term.length === 0) {
    out.push({
      code: "NO_TERM_LIFE",
      text: annualIncomePaise
        ? `No term life cover. Rule of thumb is 10× annual income = ${formatINR(annualIncomePaise * 10)}.`
        : "No term life cover recorded. Annual income not yet entered, so the 10× target cannot be computed.",
      ...(annualIncomePaise ? { figurePaise: annualIncomePaise * 10 } : {}),
    });
  } else if (annualIncomePaise && termCover < annualIncomePaise * 10) {
    out.push({ code: "TERM_COVER_LOW", text: `Term cover ${formatINR(termCover)} is below 10× annual income (${formatINR(annualIncomePaise * 10)}).`, figurePaise: annualIncomePaise * 10 - termCover });
  }
  const health = active.filter((p) => p.kind === "health");
  if (health.length === 0) out.push({ code: "NO_HEALTH", text: "No health cover recorded." });
  else if (health.every((p) => p.isEmployerProvided)) {
    const cover = health.reduce((s, p) => s + (p.coverPaise ?? 0), 0);
    out.push({
      code: "EMPLOYER_ONLY_HEALTH",
      text: `The only health cover is employer-provided${cover ? ` (${formatINR(cover)})` : ""} — it ends with the job. Counted, but not owned.`,
      ...(cover ? { figurePaise: cover } : {}),
    });
  }
  for (const p of active) {
    if (p.renewalOn && !p.linkedFundId) {
      const d = daysBetween(today, p.renewalOn);
      if (d >= 0 && d <= 30) out.push({ code: "RENEWAL_UNFUNDED", text: `A ${p.kind.replace("_", " ")} renewal is due in ${d} days with no sinking fund behind it.` });
    }
  }
  if (annualIncomePaise === null) out.push({ code: "INCOME_NOT_ENTERED", text: "Income not yet entered." });
  return out;
}

export interface LadderInput {
  today: ISODate;
  surplusPaise: Paise;
  policies: readonly Policy[];
  annualIncomePaise: Paise | null;
  emergency: { savedPaise: Paise; months: number; avgMonthlyOutflowPaise: Paise } | null;
  loan: { balancePaise: Paise | null; rateBps: number | null } | null;
  sinkingShortfalls: ReadonlyArray<{ name: string; shortPaise: Paise }>;
  goals: ReadonlyArray<{ name: string; targetDate: ISODate | null; remainingPaise: Paise }>;
  chits: ReadonlyArray<{ name: string; payoutMonth: string | null; expectedPayoutPaise: Paise | null }>;
}

export interface Rung {
  n: number;
  key: "protection" | "emergency" | "debt" | "sinking" | "goals" | "chit";
  title: string;
  lines: string[];
  allocatePaise: Paise;
  status: "gap" | "ok" | "not_entered" | "info";
}

export function surplusLadder(i: LadderInput): { rungs: Rung[]; leftoverPaise: Paise; disclaimer: string } {
  let left = Math.max(0, i.surplusPaise);
  const rungs: Rung[] = [];
  const take = (want: Paise) => {
    const t = Math.min(left, Math.max(0, want));
    left -= t;
    return t;
  };

  const gaps = protectionGap(i.policies, i.annualIncomePaise, i.today).filter((g) => g.code !== "INCOME_NOT_ENTERED");
  rungs.push({
    n: 1,
    key: "protection",
    title: "Protection gap",
    lines: gaps.length ? gaps.map((g) => g.text) : ["Term and health cover recorded with no gap found."],
    allocatePaise: 0,
    status: gaps.length ? "gap" : "ok",
  });

  if (!i.emergency || i.emergency.avgMonthlyOutflowPaise === 0) {
    rungs.push({ n: 2, key: "emergency", title: "Emergency fund", lines: ["Average monthly outflow not yet available."], allocatePaise: 0, status: "not_entered" });
  } else {
    const target = emergencyTarget({ today: i.today, emergencyFundMonths: i.emergency.months, avgMonthlyExpensePaise: i.emergency.avgMonthlyOutflowPaise });
    const short = Math.max(0, target - i.emergency.savedPaise);
    const a = take(short);
    rungs.push({
      n: 2,
      key: "emergency",
      title: "Emergency fund",
      lines: [`Target ${i.emergency.months} × ${formatINR(i.emergency.avgMonthlyOutflowPaise)} = ${formatINR(target)}; held ${formatINR(i.emergency.savedPaise)}; short ${formatINR(short)}.`, "Keep it instant-access."],
      allocatePaise: a,
      status: short > 0 ? "gap" : "ok",
    });
  }

  if (!i.loan || i.loan.rateBps === null || i.loan.balancePaise === null) {
    rungs.push({ n: 3, key: "debt", title: "Debt vs invest", lines: ["Loan balance / rate not yet entered."], allocatePaise: 0, status: "not_entered" });
  } else {
    const yearly = mulDiv(i.loan.balancePaise, i.loan.rateBps, 10_000);
    rungs.push({
      n: 3,
      key: "debt",
      title: "Debt vs invest",
      lines: [
        `Prepaying the loan earns a guaranteed, tax-free ${formatBps(i.loan.rateBps, 1)} — its own rate.`,
        `At the current balance that is ${formatINR(yearly)} of interest a year. Compare with a realistic post-tax return of a similar-risk option and decide.`,
      ],
      allocatePaise: 0,
      status: "info",
    });
  }

  const sinkingShort = i.sinkingShortfalls.reduce((s, x) => s + x.shortPaise, 0);
  const sinkingA = take(sinkingShort);
  rungs.push({
    n: 4,
    key: "sinking",
    title: "Sinking funds",
    lines: i.sinkingShortfalls.length ? i.sinkingShortfalls.map((s) => `${s.name}: short ${formatINR(s.shortPaise)} of its next due amount.`) : ["All sinking funds are on schedule."],
    allocatePaise: sinkingA,
    status: sinkingShort > 0 ? "gap" : "ok",
  });

  const goalLines: string[] = [];
  let goalA = 0;
  for (const g of i.goals) {
    const h = horizonOf(i.today, g.targetDate);
    if (!h) {
      goalLines.push(`${g.name}: target date not yet entered.`);
      continue;
    }
    const m = g.targetDate ? monthsBetween(i.today, g.targetDate) : 0;
    const guide = HORIZON_GUIDE[h];
    goalLines.push(`${g.name}: ${formatINR(g.remainingPaise)} needed in ${m} months → a ${guide.label} horizon. Prioritise ${guide.characteristic.toLowerCase()} (e.g. ${guide.category}).`);
    goalA += take(g.remainingPaise);
  }
  rungs.push({ n: 5, key: "goals", title: "Goals, matched by horizon", lines: goalLines.length ? goalLines : ["No goals entered yet."], allocatePaise: goalA, status: goalLines.length ? "info" : "not_entered" });

  rungs.push({
    n: 6,
    key: "chit",
    title: "Chit payout routing",
    lines: i.chits.length
      ? i.chits.map((c) => `${c.name}: payout ${c.expectedPayoutPaise ? formatINR(c.expectedPayoutPaise) : "amount not yet entered"}${c.payoutMonth ? ` in ${c.payoutMonth}` : ""} — pre-decide its destination.`)
      : ["No chits."],
    allocatePaise: 0,
    status: "info",
  });

  return { rungs, leftoverPaise: left, disclaimer: DISCLAIMER };
}
