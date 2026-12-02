/** Helpers that turn Appendix A into inputs for lib/money (tests + seed reconcile). */
import { buildSnapshot, type CategoryRef, type MonthSnapshot } from "@/lib/money/compare";
import type { HHExpense, HHFundFlow } from "@/lib/money/household";
import { CATEGORIES, FUNDS, LEDGER, type LedgerLine, type LedgerMonth } from "./appendix-a";

export const P = (rupees: number) => rupees * 100;

export const CATEGORY_REFS: CategoryRef[] = CATEGORIES.map((c) => ({ id: c.key, name: c.name, block: c.block, mergedIntoId: c.mergedInto ?? null }));

export function ledgerMonth(month: string): LedgerMonth {
  const m = LEDGER.find((x) => x.month === month);
  if (!m) throw new Error(`no ledger month ${month}`);
  return m;
}

export function allLines(m: LedgerMonth): Array<LedgerLine & { block: "commitment" | "house" | "extra" }> {
  return [
    ...m.commitment.map((l) => ({ ...l, block: "commitment" as const })),
    ...m.house.map((l) => ({ ...l, block: "house" as const })),
    ...m.extra.map((l) => ({ ...l, block: "extra" as const })),
  ];
}

export function ledgerSnapshot(month: string): MonthSnapshot {
  const m = ledgerMonth(month);
  const lines = allLines(m);
  return buildSnapshot(
    month,
    lines.filter((l) => l.category).map((l) => ({ categoryId: l.category as string, amountPaise: P(l.amount) })),
    CATEGORY_REFS,
    lines.filter((l) => l.fund).map((l) => ({ fundId: l.fund as string, name: FUNDS.find((f) => f.key === l.fund)?.name ?? l.label, amountPaise: P(l.amount) })),
  );
}

export function ledgerExpenses(month: string): HHExpense[] {
  return allLines(ledgerMonth(month))
    .filter((l) => l.category)
    .map((l) => ({ amountPaise: P(l.amount), block: l.block, paidByUserId: "owner", split: "shared", status: l.paid ? "paid" : "planned" }));
}

export function ledgerFundFlows(month: string): HHFundFlow[] {
  return allLines(ledgerMonth(month))
    .filter((l) => l.fund)
    .map((l) => ({ amountPaise: P(l.amount), isChit: true }));
}
