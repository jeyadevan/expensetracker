"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { api, type ExpenseFilters } from "@/lib/api/client";
import { Q } from "@/lib/queries";
import { useUI } from "@/lib/ui-store";
import { firstOfMonth, formatDay, lastOfMonth, monthOf, todayIST } from "@/lib/money/dates";
import { formatINR } from "@/lib/money/paise";
import { paymentMethods } from "@/lib/schemas";
import { Badge, Button, Card, Empty, ErrorNote, Field, Input, Loading, MoneyInput, PageHeader, Select, Sheet } from "@/components/ui";
import { MonthPicker } from "@/components/month-picker";
import { useMe } from "@/components/providers";
import type { Expense } from "@/lib/api/types";

function ExpensesInner() {
  const sp = useSearchParams();
  const qc = useQueryClient();
  const showToast = useUI((s) => s.showToast);
  const me = useMe();
  const [month, setMonth] = useState(sp.get("month") ?? monthOf(todayIST()));
  const [category, setCategory] = useState(sp.get("category") ?? "");
  const [method, setMethod] = useState("");
  const [status, setStatus] = useState("");
  const [paidBy, setPaidBy] = useState("");
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  // ask the server once typing pauses, not on every letter
  useEffect(() => {
    const t = window.setTimeout(() => setSearch(searchText.trim()), 250);
    return () => window.clearTimeout(t);
  }, [searchText]);
  const [min, setMin] = useState<number | null>(null);
  const [max, setMax] = useState<number | null>(null);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [moreFilters, setMoreFilters] = useState(false);
  const extraActive = [method, status, paidBy].filter(Boolean).length + (min !== null ? 1 : 0) + (max !== null ? 1 : 0);

  const filters: ExpenseFilters = { month, category, method, status, paidBy, q: search, min: min ?? undefined, max: max ?? undefined };
  const q = useQuery(Q.expenses(filters));
  const cats = useQuery(Q.categories());
  const catById = useMemo(() => new Map((cats.data ?? []).map((c) => [c.id, c])), [cats.data]);
  const memberName = new Map((me.data?.members ?? []).map((m) => [m.id, m.name]));
  const viewer = me.data?.user.role === "viewer";

  const del = useMutation({
    mutationFn: (id: string) => api.deleteExpense(id),
    onSuccess: (_r, id) => {
      void qc.invalidateQueries();
      showToast("Expense deleted", { label: "Undo", run: () => void api.restoreExpense(id).then(() => qc.invalidateQueries()) });
    },
  });

  const rows = useMemo(() => q.data ?? [], [q.data]);
  const byDay = useMemo(() => {
    const m = new Map<string, Expense[]>();
    for (const e of rows) m.set(e.spentOn, [...(m.get(e.spentOn) ?? []), e]);
    return [...m.entries()];
  }, [rows]);
  // totals come from the rows on screen — the same rows any figure is computed from
  const total = rows.reduce((a, e) => a + e.amountPaise, 0);
  const settled = rows.filter((e) => e.status === "paid").reduce((a, e) => a + e.amountPaise, 0);

  return (
    <>
      <PageHeader title="Expenses" help="log" sub={`${rows.length} entries · ${formatINR(total)} · ✓ settled ${formatINR(settled)} · ○ pending ${formatINR(total - settled)}`}>
        <div className="flex gap-2">
          <MonthPicker value={month} onChange={setMonth} />
          <a className="btn btn--secondary" href={api.exportUrl("csv", { from: firstOfMonth(month), to: lastOfMonth(month) })}>
            CSV
          </a>
        </div>
      </PageHeader>

      <Card className="mb-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="Search notes">
            <Input type="search" value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="e.g. milk" />
          </Field>
          <Field label="Category">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All</option>
              {(cats.data ?? [])
                .filter((c) => !c.mergedIntoId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {c.name}
                  </option>
                ))}
            </Select>
          </Field>
          <div className="col-span-2 flex items-end md:hidden">
            <button className="btn btn--secondary !px-0" aria-expanded={moreFilters} onClick={() => setMoreFilters((v) => !v)}>
              {moreFilters ? "Fewer filters" : `More filters${extraActive ? ` (${extraActive})` : ""}`}
            </button>
          </div>
          <div className={moreFilters ? "contents" : "hidden md:contents"}>
          <Field label="Method">
            <Select value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="">All</option>
              {paymentMethods.map((m) => (
                <option key={m} value={m}>
                  {m.toUpperCase()}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All</option>
              <option value="paid">✓ Paid</option>
              <option value="planned">○ Planned</option>
            </Select>
          </Field>
          <Field label="Min ₹">
            <MoneyInput value={min} onChange={setMin} />
          </Field>
          <Field label="Max ₹">
            <MoneyInput value={max} onChange={setMax} />
          </Field>
          {(me.data?.members.length ?? 0) > 1 && (
            <Field label="Paid by">
              <Select value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
                <option value="">Anyone</option>
                {me.data?.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          </div>
        </div>
      </Card>

      <ErrorNote error={q.error} />
      {q.isLoading && !q.data ? (
        <Loading variant="list" />
      ) : byDay.length === 0 ? (
        <Empty title="No expenses match">Change the month or clear filters.</Empty>
      ) : (
        <div className={q.isPlaceholderData ? "is-refreshing space-y-3" : "space-y-3"} aria-busy={q.isPlaceholderData}>
          {byDay.map(([day, list]) => (
            <Card key={day}>
              <div className="label mb-1 flex justify-between">
                <span>{formatDay(day)}</span>
                <span className="num">{formatINR(list.reduce((a, e) => a + e.amountPaise, 0))}</span>
              </div>
              <ul className="divide-y divide-line">
                {list.map((e) => {
                  const c = catById.get(e.categoryId);
                  return (
                    <li key={e.id} className="flex items-center gap-3 py-2">
                      <span aria-hidden className="text-lg">
                        {c?.icon}
                      </span>
                      <button className="min-h-11 min-w-0 flex-1 rounded-[var(--r-sm)] text-left" onClick={() => !viewer && setEditing(e)} disabled={viewer}>
                        <p className="truncate">{e.note || c?.name}</p>
                        <p className="truncate text-xs text-muted">
                          {e.note && e.note !== c?.name && !c?.aliases.includes(e.note) ? `${c?.name} · ` : ""}
                          {e.paymentMethod.toUpperCase()}
                          {memberName.size > 1 && e.paidByUserId ? ` · ${memberName.get(e.paidByUserId) ?? ""}` : ""}
                          {e.isPrivate ? " · private" : ""}
                          {e.split === "personal" ? " · personal" : ""}
                        </p>
                      </button>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="num font-medium">
                          {e.status === "planned" ? "○ " : "✓ "}
                          {formatINR(e.amountPaise)}
                        </span>
                        <span className="flex gap-1">
                          {e.tags.includes("over_cap") && <Badge tone="bad">over cap</Badge>}
                          {e.isRecurringInstance && <Badge>auto</Badge>}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}
        </div>
      )}
      {editing && <EditSheet e={editing} onClose={() => setEditing(null)} onDelete={() => (del.mutate(editing.id), setEditing(null))} />}
    </>
  );
}

function EditSheet({ e, onClose, onDelete }: { e: Expense; onClose: () => void; onDelete: () => void }) {
  const qc = useQueryClient();
  const cats = useQuery(Q.categories());
  const [amount, setAmount] = useState<number | null>(e.amountPaise);
  const [categoryId, setCategoryId] = useState(e.categoryId);
  const [spentOn, setSpentOn] = useState(e.spentOn);
  const [note, setNote] = useState(e.note ?? "");
  const [status, setStatus] = useState(e.status);
  const [err, setErr] = useState<unknown>(null);
  const save = useMutation({
    mutationFn: () => api.updateExpense(e.id, { amountPaise: amount ?? e.amountPaise, categoryId, spentOn, note: note || null, status }),
    onSuccess: () => {
      void qc.invalidateQueries();
      onClose();
    },
    onError: setErr,
  });
  return (
    <Sheet open onClose={onClose} title="Edit expense">
      <div className="grid gap-3">
        <Field label="Amount">
          <MoneyInput value={amount} onChange={setAmount} />
        </Field>
        <Field label="Category">
          <Select value={categoryId} onChange={(ev) => setCategoryId(ev.target.value)}>
            {(cats.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
                {c.mergedIntoId ? " (merged)" : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Date">
          <Input type="date" value={spentOn} onChange={(ev) => setSpentOn(ev.target.value)} />
        </Field>
        <Field label="Note">
          <Input value={note} onChange={(ev) => setNote(ev.target.value)} />
        </Field>
        <Field label="Status">
          <Select value={status} onChange={(ev) => setStatus(ev.target.value as "paid" | "planned")}>
            <option value="paid">✓ Paid</option>
            <option value="planned">○ Planned</option>
          </Select>
        </Field>
        <ErrorNote error={err} />
        <div className="flex gap-2">
          <Button variant="danger" onClick={onDelete}>
            Delete
          </Button>
          <Button className="flex-1" onClick={() => save.mutate()} disabled={save.isPending || !amount}>
            Save
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

export default function ExpensesPage() {
  return (
    <Suspense>
      <ExpensesInner />
    </Suspense>
  );
}
