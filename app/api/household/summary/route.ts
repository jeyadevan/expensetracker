import { q, route } from "@/lib/server/http";
import { firstOfMonth, lastOfMonth, monthOf, todayIST } from "@/lib/money/dates";
import { fairShare, householdPosition } from "@/lib/money/household";
import { contributionsBetween, expensesBetween, loadCategories, loadFunds, loadMembers, monthIncome } from "@/lib/server/data";

/** §6.2 — household + per-person view, fair share and settle-up. */
export const GET = route({}, async ({ db, req, householdId }) => {
  const month = q(req, "month") ?? monthOf(todayIST());
  const [members, cats, funds, exp, contribs, income] = await Promise.all([
    loadMembers(db, householdId),
    loadCategories(db, householdId),
    loadFunds(db, householdId),
    expensesBetween(db, householdId, firstOfMonth(month), lastOfMonth(month)),
    contributionsBetween(db, householdId, firstOfMonth(month), lastOfMonth(month)),
    monthIncome(db, householdId, month),
  ]);
  const block = new Map(cats.map((c) => [c.id, c.block]));
  const chit = new Set(funds.filter((f) => f.kind === "chit").map((f) => f.id));
  const hhExp = exp.map((e) => ({ amountPaise: e.amountPaise, block: block.get(e.categoryId) ?? ("house" as const), paidByUserId: e.paidByUserId, split: e.split, status: e.status }));
  const incomes = income.rows.map((r) => ({ userId: r.userId ?? "", amountPaise: r.amountPaise }));
  const flows = contribs.filter((c) => c.amountPaise > 0 && c.source !== "payout").map((c) => ({ amountPaise: c.amountPaise, isChit: chit.has(c.fundId), paidByUserId: c.paidByUserId }));
  const position = householdPosition(incomes, hhExp, flows);
  const shares = fairShare(
    members.map((m) => m.id),
    incomes,
    hhExp,
  );
  const people = members.map((m) => {
    const share = shares.find((x) => x.userId === m.id);
    const mine = hhExp.filter((e) => e.paidByUserId === m.id);
    return {
      ...m,
      income: income.rows.filter((r) => r.userId === m.id).reduce((a, r) => a + r.amountPaise, 0),
      incomeEntered: income.rows.some((r) => r.userId === m.id),
      paidTotal: mine.reduce((a, e) => a + e.amountPaise, 0),
      savingsPaid: flows.filter((f) => f.paidByUserId === m.id).reduce((a, f) => a + f.amountPaise, 0),
      ...share,
    };
  });
  return { month, position, people, incomeRows: income.rows };
});
