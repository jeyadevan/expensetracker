/** SPEC §6.2 / §6.3 — household position, cash out vs expense, fair share. */
import { bps, mulDiv, type Paise } from "./paise";

export type Block = "commitment" | "house" | "extra";

export interface HHExpense {
  amountPaise: Paise;
  block: Block;
  paidByUserId: string | null;
  split: "shared" | "personal";
  status?: "planned" | "paid";
}

export interface HHIncome {
  userId: string;
  amountPaise: Paise;
}

export interface HHFundFlow {
  amountPaise: Paise;
  /** chit payments are cash out but savings */
  isChit: boolean;
  paidByUserId?: string | null;
}

export interface HouseholdPosition {
  householdIncome: Paise | null;
  committedSavings: Paise;
  chitSavings: Paise;
  fixedCommitments: Paise;
  variableSpend: Paise;
  extraSpend: Paise;
  /** what is consumed */
  expense: Paise;
  /** what leaves the bank = expense + savings outflows */
  cashOut: Paise;
  surplus: Paise | null;
  savingsRateBps: number | null;
}

export function householdPosition(incomes: readonly HHIncome[], expenses: readonly HHExpense[], flows: readonly HHFundFlow[]): HouseholdPosition {
  const householdIncome = incomes.length ? incomes.reduce((s, x) => s + x.amountPaise, 0) : null;
  const committedSavings = flows.reduce((s, f) => s + f.amountPaise, 0);
  const chitSavings = flows.filter((f) => f.isChit).reduce((s, f) => s + f.amountPaise, 0);
  const by = (b: Block) => expenses.filter((e) => e.block === b).reduce((s, e) => s + e.amountPaise, 0);
  const fixedCommitments = by("commitment");
  const variableSpend = by("house");
  const extraSpend = by("extra");
  const expense = fixedCommitments + variableSpend + extraSpend;
  const surplus = householdIncome === null ? null : householdIncome - committedSavings - expense;
  const savingsRateBps = householdIncome === null || surplus === null ? null : bps(committedSavings + Math.max(surplus, 0), householdIncome);
  return { householdIncome, committedSavings, chitSavings, fixedCommitments, variableSpend, extraSpend, expense, cashOut: expense + committedSavings, surplus, savingsRateBps };
}

export interface PersonShare {
  userId: string;
  income: Paise;
  paidShared: Paise;
  personalSpend: Paise;
  fairShare: Paise;
  /** positive = this person is owed money; negative = owes */
  settle: Paise;
}

/**
 * Fair share = shared_cost × their_income / household_income.
 * Rounding remainders are assigned to the last person so shares sum exactly.
 */
export function fairShare(userIds: readonly string[], incomes: readonly HHIncome[], expenses: readonly HHExpense[]): PersonShare[] {
  const incomeOf = (u: string) => incomes.filter((i) => i.userId === u).reduce((s, i) => s + i.amountPaise, 0);
  const total = userIds.reduce((s, u) => s + incomeOf(u), 0);
  const shared = expenses.filter((e) => e.split === "shared");
  const sharedCost = shared.reduce((s, e) => s + e.amountPaise, 0);
  let assigned = 0;
  return userIds.map((u, idx) => {
    const income = incomeOf(u);
    const isLast = idx === userIds.length - 1;
    const fair = isLast ? sharedCost - assigned : total > 0 ? mulDiv(sharedCost, income, total) : mulDiv(sharedCost, 1, userIds.length);
    assigned += fair;
    const paidShared = shared.filter((e) => e.paidByUserId === u).reduce((s, e) => s + e.amountPaise, 0);
    const personalSpend = expenses.filter((e) => e.split === "personal" && e.paidByUserId === u).reduce((s, e) => s + e.amountPaise, 0);
    return { userId: u, income, paidShared, personalSpend, fairShare: fair, settle: paidShared - fair };
  });
}

/** Settled (paid / ✓) subtotal — SPEC Appendix A.4. */
export function settledSubtotal(expenses: readonly HHExpense[]): Paise {
  return expenses.filter((e) => e.status === "paid").reduce((s, e) => s + e.amountPaise, 0);
}
