import { and, desc, eq, gte, isNull, like, lte, or, type SQL } from "drizzle-orm";
import { HttpError, q, route, uid } from "@/lib/server/http";
import { expenseInput } from "@/lib/schemas";
import * as s from "@/drizzle/schema";
import { addDays, firstOfMonth, lastOfMonth, monthOf } from "@/lib/money/dates";
import { capStatus } from "@/lib/money/caps";
import { formatINR } from "@/lib/money/paise";
import { budgetLines, categoryRefs, evaluateMonthAlerts, expensesBetween, insertAlert, loadBudgets, loadCategories, loadMembers, loadSettings, redactExpense, spendByCanonical } from "@/lib/server/data";
import { canonicalId } from "@/lib/money/compare";
import { sinkingPayout } from "@/lib/server/jobs";

export const GET = route({}, async ({ db, req, householdId, userId }) => {
  const month = q(req, "month");
  const from = q(req, "from") ?? (month ? firstOfMonth(month) : "0000-01-01");
  const to = q(req, "to") ?? (month ? lastOfMonth(month) : "9999-12-31");
  const where: SQL[] = [eq(s.expenses.householdId, householdId), gte(s.expenses.spentOn, from), lte(s.expenses.spentOn, to), isNull(s.expenses.deletedAt)];
  const cat = q(req, "category");
  if (cat) {
    // a canonical category includes everything merged into it (§7.3)
    const cats = await loadCategories(db, householdId);
    const refs = new Map(categoryRefs(cats).map((c) => [c.id, c]));
    const ids = cats.filter((c) => canonicalId(c.id, refs) === cat || c.id === cat).map((c) => c.id);
    where.push(or(...ids.map((id) => eq(s.expenses.categoryId, id))) as SQL);
  }
  const method = q(req, "method");
  if (method) where.push(eq(s.expenses.paymentMethod, method as (typeof s.expenses.paymentMethod.enumValues)[number]));
  const paidBy = q(req, "paidBy");
  if (paidBy) where.push(eq(s.expenses.paidByUserId, paidBy));
  const status = q(req, "status");
  if (status === "paid" || status === "planned") where.push(eq(s.expenses.status, status));
  const min = q(req, "min");
  if (min) where.push(gte(s.expenses.amountPaise, Number(min)));
  const max = q(req, "max");
  if (max) where.push(lte(s.expenses.amountPaise, Number(max)));
  const search = q(req, "q");
  if (search) where.push(like(s.expenses.note, `%${search.replace(/[%_]/g, "")}%`));
  const tag = q(req, "tag");
  if (tag) where.push(like(s.expenses.tags, `%"${tag.replace(/["%_]/g, "")}"%`));
  const rows = await db.select().from(s.expenses).where(and(...where)).orderBy(desc(s.expenses.spentOn), desc(s.expenses.createdAt)).limit(2000);
  return rows.map((r) => redactExpense(r, userId));
});

export const POST = route({ write: true }, async ({ db, req, householdId, userId }) => {
  const input = expenseInput.parse(await req.json());
  // offline replays are idempotent by client-generated id
  if (input.id) {
    const dup = await db.select().from(s.expenses).where(and(eq(s.expenses.id, input.id), eq(s.expenses.householdId, householdId)));
    if (dup[0]) return { expense: dup[0], replay: true };
  }
  const cats = await loadCategories(db, householdId);
  const cat = cats.find((c) => c.id === input.categoryId);
  if (!cat) throw new HttpError(400, "Unknown category");
  const members = await loadMembers(db, householdId);
  const paidBy = input.paidByUserId ?? userId;
  if (!members.some((m) => m.id === paidBy)) throw new HttpError(400, "paid_by must be a household member");

  // duplicate guard: same category + amount within 10 minutes
  if (!input.confirmDuplicate) {
    const since = new Date(Date.now() - 10 * 60_000).toISOString();
    const near = await db
      .select({ id: s.expenses.id })
      .from(s.expenses)
      .where(and(eq(s.expenses.householdId, householdId), eq(s.expenses.categoryId, input.categoryId), eq(s.expenses.amountPaise, input.amountPaise), gte(s.expenses.createdAt, since), isNull(s.expenses.deletedAt)));
    if (near[0]) throw new HttpError(409, "Looks like this was already logged", { code: "DUPLICATE" });
  }

  // closed category → confirm tap, tag over_cap (§4.2, no silent blocking)
  const month = monthOf(input.spentOn);
  const tags = [...input.tags];
  if (input.split === "shared") {
    const refs = new Map(categoryRefs(cats).map((c) => [c.id, c]));
    const canon = canonicalId(cat.id, refs);
    const budgets = await loadBudgets(db, householdId, month);
    const line = budgetLines(budgets, new Map(cats.map((c) => [c.id, c]))).find((b) => b.categoryId === canon);
    if (line) {
      const settings = await loadSettings(db, householdId);
      const monthExp = await expensesBetween(db, householdId, firstOfMonth(month), lastOfMonth(month));
      const spent = spendByCanonical(monthExp, cats).get(canon) ?? 0;
      const st = capStatus(line, spent, { warnPct: settings.warnThreshold, criticalPct: settings.criticalThreshold });
      if (st.state === "closed" || spent + input.amountPaise >= st.effectiveCap) {
        if (st.state === "closed" && !input.confirmOverCap)
          throw new HttpError(409, `${cat.name} is over its cap for this month`, { code: "OVER_CAP", spent, cap: st.effectiveCap });
        if (spent + input.amountPaise > st.effectiveCap && !tags.includes("over_cap")) tags.push("over_cap");
      }
    }
  }

  const row = {
    id: input.id ?? uid(),
    householdId,
    categoryId: input.categoryId,
    amountPaise: input.amountPaise,
    spentOn: input.spentOn,
    paidByUserId: paidBy,
    payeeId: input.payeeId ?? null,
    status: input.status,
    isPrivate: input.isPrivate,
    split: input.split,
    note: input.note ?? null,
    paymentMethod: input.paymentMethod,
    tags,
    createdByUserId: userId,
  };
  await db.insert(s.expenses).values(row);

  // anomaly: > 2.5× the category's 90-day median
  const hist = await db
    .select({ a: s.expenses.amountPaise })
    .from(s.expenses)
    .where(and(eq(s.expenses.householdId, householdId), eq(s.expenses.categoryId, input.categoryId), gte(s.expenses.spentOn, addDays(input.spentOn, -90)), isNull(s.expenses.deletedAt)));
  const sorted = hist.map((h) => h.a).sort((a, b) => a - b);
  if (sorted.length >= 5) {
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
    if (input.amountPaise * 2 > median * 5)
      await insertAlert(db, householdId, { type: "ANOMALY", severity: "info", title: `Unusually large ${cat.name}`, body: `${formatINR(input.amountPaise)} is over 2.5× the 90-day median of ${formatINR(median)}.`, dedupeKey: `ANOMALY:${row.id}`, categoryId: cat.id, payload: { link: `/expenses?category=${cat.id}` } });
  }

  const payout = await sinkingPayout(db, householdId, row);
  const { fired } = await evaluateMonthAlerts(db, householdId, month);
  return { expense: row, alertsFired: fired, sinkingPayout: payout };
});
