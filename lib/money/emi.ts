/** SPEC §5.6 — big-purchase modelling: down payment, loan, EMI, affordability. */
import { div, fromBps, fromInt, mul, ONE, pow, toPaiseRound } from "./fixed";
import { bps, divCeil, mulDiv, type Paise } from "./paise";

/** Standard reducing-balance EMI, rounded to the paisa. rate in bps p.a. */
export function emi(loan: Paise, rateBps: number, months: number): Paise {
  if (loan <= 0 || months <= 0) return 0;
  if (rateBps <= 0) return divCeil(loan, months);
  const r = fromBps(rateBps, 12);
  const f = pow(ONE + r, months);
  const num = mul(mul(fromInt(loan), r), f);
  return toPaiseRound(div(num, f - ONE));
}

export interface PurchaseInput {
  purchasePricePaise: Paise;
  /** down payment, bps of price (2000 = 20%) */
  downPaymentBps: number;
  oneTimeCostsPaise: Paise;
  loanRateBps: number;
  loanTenureMonths: number;
  expectedIncomePaise: Paise | null;
  existingEmiPaise: Paise;
  maxEmiToIncomePct: number;
  /** what the user saves toward it each month (for the wait-time trade-off) */
  savingPerMonthPaise?: Paise;
  savedPaise?: Paise;
}

export interface PurchasePlan {
  downPayment: Paise;
  targetPaise: Paise;
  loan: Paise;
  emi: Paise;
  totalInterest: Paise;
  emiToIncomeBps: number | null;
  allEmiToIncomeBps: number | null;
  newEmiCap: Paise;
  monthsToSave: number | null;
  warnings: string[];
}

export function purchasePlan(i: PurchaseInput): PurchasePlan {
  const downPayment = mulDiv(i.purchasePricePaise, i.downPaymentBps, 10_000);
  const targetPaise = downPayment + i.oneTimeCostsPaise;
  const loan = i.purchasePricePaise - downPayment;
  const e = emi(loan, i.loanRateBps, i.loanTenureMonths);
  const totalInterest = e * i.loanTenureMonths - loan;
  const income = i.expectedIncomePaise;
  const emiToIncomeBps = income ? bps(e, income) : null;
  const allEmiToIncomeBps = income ? bps(e + i.existingEmiPaise, income) : null;
  const warnings: string[] = [];
  if (emiToIncomeBps !== null && emiToIncomeBps > i.maxEmiToIncomePct * 100) warnings.push(`EMI is above your ${i.maxEmiToIncomePct}% of income limit`);
  if (allEmiToIncomeBps !== null && allEmiToIncomeBps > 5_000) warnings.push("All EMIs together exceed 50% of income");
  if (income === null) warnings.push("Income not yet entered — EMI-to-income cannot be checked");
  const remaining = Math.max(0, targetPaise - (i.savedPaise ?? 0));
  const monthsToSave = i.savingPerMonthPaise && i.savingPerMonthPaise > 0 ? divCeil(remaining, i.savingPerMonthPaise) : remaining === 0 ? 0 : null;
  return {
    downPayment,
    targetPaise,
    loan,
    emi: e,
    totalInterest,
    emiToIncomeBps,
    allEmiToIncomeBps,
    newEmiCap: i.existingEmiPaise + e,
    monthsToSave,
    warnings,
  };
}

/** Down-payment slider: trade-off rows from minBps to maxBps. */
export function downPaymentTradeoff(base: PurchaseInput, stepsBps: readonly number[]): Array<{ downPaymentBps: number } & PurchasePlan> {
  return stepsBps.map((d) => ({ downPaymentBps: d, ...purchasePlan({ ...base, downPaymentBps: d }) }));
}

/** Months saved by prepaying `prepay` now while keeping the EMI unchanged. */
export function prepaymentSavesMonths(balance: Paise, rateBps: number, emiPaise: Paise, prepay: Paise): number | null {
  const n0 = monthsToRepay(balance, rateBps, emiPaise);
  const n1 = monthsToRepay(Math.max(0, balance - prepay), rateBps, emiPaise);
  if (n0 === null || n1 === null) return null;
  return n0 - n1;
}

/**
 * Simulate repayment month by month (integer paise) until the balance is cleared.
 * The final instalment absorbs up to ₹1 of accumulated rounding, as lenders do.
 */
export function monthsToRepay(balance: Paise, rateBps: number, emiPaise: Paise): number | null {
  let b = balance;
  for (let m = 0; m < 1200; m++) {
    if (b <= 0) return m;
    const interest = mulDiv(b, rateBps, 120_000);
    if (emiPaise <= interest) return null;
    b = b + interest - emiPaise;
    if (b <= 100) return m + 1;
  }
  return null;
}
