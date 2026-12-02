/** SPEC §5.2 savings-first allocation and §5.3 feasibility with three computed fixes. */
import { monthsBetween, addMonths, monthOf, type ISODate, type Month } from "./dates";
import { divCeil, mulDiv, type Paise } from "./paise";
import type { FundKind } from "./funds";

export interface PlanFund {
  id: string;
  name: string;
  kind: FundKind;
  status: "active" | "paused" | "done";
  priority: number;
  targetPaise: Paise | null;
  targetDate: ISODate | null;
  savedPaise: Paise;
  monthlyCapPaise: Paise | null;
  /** chits: fixed monthly payment */
  chitMonthlyPaise?: Paise | null;
  /** Σ monthly-equivalent of recurring rules that auto-post into this fund (a SIP, a standing transfer) */
  recurringPmPaise?: Paise;
}

/** The slice of a recurring rule the plan needs. */
export interface PlanRecurringRule {
  fundId: string | null;
  amountPaise: Paise;
  cadence: "monthly" | "weekly" | "yearly";
  startOn: ISODate | null;
  endOn: ISODate | null;
}

/** Monthly-equivalent of a rule in `month`: monthly ×1, weekly ×4, yearly 0 (sinking funds carry yearly bills); 0 outside start/end. */
export function recurringMonthlyPaise(r: PlanRecurringRule, month: Month): Paise {
  if ((r.startOn && monthOf(r.startOn) > month) || (r.endOn && monthOf(r.endOn) < month)) return 0;
  return r.cadence === "monthly" ? r.amountPaise : r.cadence === "weekly" ? r.amountPaise * 4 : 0;
}

/** fund id → Σ monthly-equivalent of the recurring rules feeding it in `month`. */
export function recurringPmByFund(rules: readonly PlanRecurringRule[], month: Month): Map<string, Paise> {
  const out = new Map<string, Paise>();
  for (const r of rules) {
    if (!r.fundId) continue;
    const v = recurringMonthlyPaise(r, month);
    if (v > 0) out.set(r.fundId, (out.get(r.fundId) ?? 0) + v);
  }
  return out;
}

export interface PlanCap {
  categoryId: string;
  name: string;
  kind: "need" | "want" | "emi" | "saving" | "giving" | "support";
  capPaise: Paise;
}

export interface PlanInput {
  today: ISODate;
  expectedIncomePaise: Paise;
  funds: readonly PlanFund[];
  fixedRecurringPaise: Paise;
  caps: readonly PlanCap[];
  mode: "savings_first" | "spend_first";
  /** only used in spend_first mode */
  manualAllocatedPaise?: Paise;
}

/** What the target and date alone ask for this month (chits: the fixed payment). 0 unless active. */
export function targetPm(f: PlanFund, today: ISODate): Paise {
  if (f.status !== "active") return 0;
  let r: Paise;
  if (f.kind === "chit") r = f.chitMonthlyPaise ?? 0;
  else if (f.targetPaise === null || !f.targetDate) r = 0;
  else {
    const remaining = f.targetPaise - f.savedPaise;
    r = remaining <= 0 ? 0 : divCeil(remaining, Math.max(monthsBetween(today, f.targetDate), 1));
  }
  return f.monthlyCapPaise !== null && f.kind !== "chit" ? Math.min(r, f.monthlyCapPaise) : r;
}

/**
 * Money the month must set aside for a fund: the larger of what its target needs and what recurring
 * rules auto-post into it (a SIP leaves the account whether or not a target is set, so it counts even
 * when the target is met or the fund is paused). Chits keep their fixed payment — their rule posts the
 * same amount, so it is not added again.
 */
export function requiredPm(f: PlanFund, today: ISODate): Paise {
  const t = targetPm(f, today);
  return f.kind === "chit" ? t : Math.max(t, f.recurringPmPaise ?? 0);
}

export interface MonthPlanResult {
  committedSavings: Paise;
  fixedRecurring: Paise;
  allocatable: Paise;
  /** what the month plan treats as spendable */
  allocated: Paise;
  capsTotal: Paise;
  headroom: Paise;
}

export function monthPlan(i: PlanInput): MonthPlanResult {
  const committedSavings = i.funds.reduce((s, f) => s + requiredPm(f, i.today), 0);
  const allocatable = i.expectedIncomePaise - committedSavings - i.fixedRecurringPaise;
  const capsTotal = i.caps.reduce((s, c) => s + c.capPaise, 0);
  const allocated = i.mode === "savings_first" ? Math.max(0, allocatable) : (i.manualAllocatedPaise ?? 0);
  return {
    committedSavings,
    fixedRecurring: i.fixedRecurringPaise,
    allocatable,
    allocated,
    capsTotal,
    headroom: allocatable - capsTotal,
  };
}

export type FeasibilityStatus = "ok" | "tight" | "infeasible";

export type FeasibilityFix =
  | { kind: "push_date"; fundId: string; fundName: string; months: number | null; newTargetDate: string | null; savesPm: Paise; covers: boolean }
  | { kind: "reduce_target"; fundId: string; fundName: string; reduceBy: Paise; savesPm: Paise; covers: boolean }
  | { kind: "cut_category"; categoryId: string; name: string; cutBy: Paise; covers: boolean };

export interface Feasibility {
  status: FeasibilityStatus;
  requiredTotal: Paise;
  headroom: Paise;
  /** money needed to get back to "ok" */
  gap: Paise;
  fixes: FeasibilityFix[];
  alert: null | { type: "PLAN_INFEASIBLE" | "PLAN_TIGHT"; severity: "critical" | "warn" };
}

export function feasibility(i: PlanInput): Feasibility {
  const fundsReq = i.funds.map((f) => ({ f, req: requiredPm(f, i.today) }));
  const requiredTotal = fundsReq.reduce((s, x) => s + x.req, 0) + i.fixedRecurringPaise + i.caps.reduce((s, c) => s + c.capPaise, 0);
  const income = i.expectedIncomePaise;
  const headroom = income - requiredTotal;
  const tightLine = mulDiv(income, 5, 100);

  const status: FeasibilityStatus = headroom < 0 ? "infeasible" : headroom < tightLine ? "tight" : "ok";
  const gap = status === "infeasible" ? -headroom : status === "tight" ? tightLine - headroom : 0;
  const fixes: FeasibilityFix[] = [];

  if (gap > 0) {
    // Fix 1 + 2: lowest-priority dated goal/sinking fund with a real requirement — only where the target
    // sets the requirement; a recurring payment at or above it would not shrink by moving the date.
    const candidates = fundsReq
      .filter(({ f, req }) => req > 0 && (f.kind === "goal" || f.kind === "sinking") && f.targetDate && f.targetPaise !== null && targetPm(f, i.today) > (f.recurringPmPaise ?? 0))
      .sort((a, b) => b.f.priority - a.f.priority);
    const lowest = candidates[0];
    if (lowest) {
      const { f, req } = lowest;
      const remaining = (f.targetPaise ?? 0) - f.savedPaise;
      const monthsLeft = Math.max(monthsBetween(i.today, f.targetDate ?? i.today), 1);
      const wanted = Math.max(0, req - gap);
      let months: number | null = null;
      if (wanted > 0) {
        for (let n = 1; n <= 600; n++) {
          if (divCeil(remaining, monthsLeft + n) <= wanted) {
            months = n;
            break;
          }
        }
      }
      const newReq = months !== null ? divCeil(remaining, monthsLeft + months) : 0;
      fixes.push({
        kind: "push_date",
        fundId: f.id,
        fundName: f.name,
        months,
        newTargetDate: months !== null && f.targetDate ? `${addMonths(monthOf(f.targetDate), months)}${f.targetDate.slice(7)}` : null,
        savesPm: req - newReq,
        covers: months !== null,
      });

      // required' = ceil((remaining − Y)/monthsLeft) ≤ wanted  ⇔  remaining − Y ≤ wanted × monthsLeft
      const reduceBy = Math.min(remaining, Math.max(0, remaining - wanted * monthsLeft));
      const reqAfter = divCeil(remaining - reduceBy, monthsLeft);
      fixes.push({ kind: "reduce_target", fundId: f.id, fundName: f.name, reduceBy, savesPm: req - reqAfter, covers: req - reqAfter >= gap });
    }

    // Fix 3: largest discretionary (want) category
    const want = [...i.caps].filter((c) => c.kind === "want" && c.capPaise > 0).sort((a, b) => b.capPaise - a.capPaise)[0];
    if (want) fixes.push({ kind: "cut_category", categoryId: want.categoryId, name: want.name, cutBy: Math.min(gap, want.capPaise), covers: want.capPaise >= gap });
  }

  return {
    status,
    requiredTotal,
    headroom,
    gap,
    fixes,
    alert: status === "infeasible" ? { type: "PLAN_INFEASIBLE", severity: "critical" } : status === "tight" ? { type: "PLAN_TIGHT", severity: "warn" } : null,
  };
}
