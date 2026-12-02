"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api/client";
import { Q } from "@/lib/queries";
import { useUI } from "@/lib/ui-store";
import { formatMonth } from "@/lib/money/dates";
import { divFloor, formatINR } from "@/lib/money/paise";
import { Badge, Bar, Button, Card, ErrorNote, Field, Loading, Money, MoneyInput, PageHeader, Segmented, Select } from "@/components/ui";
import { MonthPicker } from "@/components/month-picker";
import { useMe } from "@/components/providers";
import type { BudgetView, Category } from "@/lib/api/types";
import { FeasibilityBanner } from "@/components/feasibility";

type CapDraft = Record<string, { capPaise: number | null; rollover: boolean }>;

export default function BudgetPage() {
  const { month, setMonth } = useUI();
  const q = useQuery(Q.budget(month));
  const cats = useQuery(Q.categories());
  return (
    <>
      <PageHeader title="Budget" help="month" sub="Savings are committed first; what is left is split across category caps.">
        <MonthPicker value={month} onChange={setMonth} />
      </PageHeader>
      <ErrorNote error={q.error} />
      {!q.data || !cats.data ? <Loading variant="form" /> : <Editor key={month} b={q.data} cats={cats.data} />}
    </>
  );
}

function Editor({ b, cats }: { b: BudgetView; cats: Category[] }) {
  const qc = useQueryClient();
  const showToast = useUI((s) => s.showToast);
  const me = useMe();
  const viewer = me.data?.user.role === "viewer";
  const active = useMemo(() => cats.filter((c) => !c.mergedIntoId && !c.isArchived), [cats]);
  const [mode, setMode] = useState(b.mode);
  const [manual, setManual] = useState<number | null>(b.plan?.allocatedPaise ?? null);
  const [override, setOverride] = useState<number | null>(b.plan?.expectedIncomePaise ?? null);
  const [draft, setDraft] = useState<CapDraft>(() => Object.fromEntries(b.budgets.map((x) => [x.categoryId, { capPaise: x.capPaise, rollover: x.rolloverEnabled }])));
  useEffect(() => setMode(b.mode), [b.mode]);
  // caps that arrive from the server later (Copy last month, the other phone) join the form,
  // but never overwrite a cap being edited here
  useEffect(() => {
    setDraft((d) => {
      let changed = false;
      const n = { ...d };
      for (const x of b.budgets)
        if (!(x.categoryId in n)) {
          n[x.categoryId] = { capPaise: x.capPaise, rollover: x.rolloverEnabled };
          changed = true;
        }
      return changed ? n : d;
    });
  }, [b.budgets]);

  const save = useMutation({
    mutationFn: () =>
      api.saveBudget({
        month: b.month,
        allocationMode: mode,
        allocatedPaise: manual ?? undefined,
        expectedIncomePaise: override,
        caps: Object.entries(draft)
          .filter(([, v]) => v.capPaise !== null)
          .map(([categoryId, v]) => ({ categoryId, capPaise: v.capPaise ?? 0, rolloverEnabled: v.rollover })),
      }),
    onSuccess: () => {
      showToast("Budget saved");
      void qc.invalidateQueries();
    },
  });
  const copy = useMutation({ mutationFn: () => api.copyBudget(b.month), onSuccess: (r) => (showToast(`Copied ${r.copied} caps from last month`), void qc.invalidateQueries()) });
  const close = useMutation({ mutationFn: () => api.closeMonth(b.month), onSuccess: (r) => (showToast(r.closed ? `${formatMonth(b.month)} closed` : "Already closed"), void qc.invalidateQueries()) });

  const capsTotal = Object.values(draft).reduce((a, v) => a + (v.capPaise ?? 0), 0);
  const allocatable = mode === "savings_first" ? b.monthPlan.allocatable : (manual ?? 0);
  // with savings-first and no income there is nothing to assign yet — never show a fake negative
  const canAssign = mode === "spend_first" || b.expectedIncome !== null;
  const leftToAssign = allocatable - capsTotal;
  const statusById = new Map(b.statuses.map((s) => [s.categoryId, s]));

  const suggest = () =>
    setDraft((d) => {
      const n = { ...d };
      for (const c of active) if (c.block !== "commitment" && b.suggestions[c.id]) n[c.id] = { capPaise: b.suggestions[c.id] ?? 0, rollover: n[c.id]?.rollover ?? false };
      return n;
    });
  const distributeEvenly = () => {
    const empty = active.filter((c) => c.block !== "commitment" && !(draft[c.id]?.capPaise));
    if (!empty.length || leftToAssign <= 0) return;
    const each = divFloor(leftToAssign, empty.length * 100) * 100; // whole rupees
    setDraft((d) => ({ ...d, ...Object.fromEntries(empty.map((c) => [c.id, { capPaise: each, rollover: false }])) }));
  };

  return (
    <div className="space-y-4">
      {b.feasibility && <FeasibilityBanner f={b.feasibility} />}

      <Card title="Income" action={<Badge tone={b.expectedIncome === null ? "warn" : "good"}>{b.expectedIncome === null ? "not yet entered" : formatINR(b.expectedIncome)}</Badge>}>
        <IncomeEditor month={b.month} rows={b.incomeRows} />
        <Field className="mt-3" label="Expected income override (optional)" hint="Leave empty to use the incomes above.">
          <MoneyInput value={override} onChange={setOverride} />
        </Field>
      </Card>

      <Card title="Allocation">
        <Segmented
          label="Allocation mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: "savings_first", label: "Savings first" },
            { value: "spend_first", label: "Spend first" },
          ]}
        />
        {mode === "savings_first" ? (
          <ul className="mt-3 space-y-1 text-sm">
            <li className="flex justify-between">
              <span className="text-muted">Expected income</span>
              <Money paise={b.expectedIncome} />
            </li>
            <li className="flex justify-between">
              <span className="text-muted">− Committed savings (funds’ required/month, SIPs and chits)</span>
              <span className="num">{formatINR(b.monthPlan.committedSavings)}</span>
            </li>
            <li className="flex justify-between">
              <span className="text-muted">− Fixed recurring (rent, EMI, …)</span>
              <span className="num">{formatINR(b.monthPlan.fixedRecurring)}</span>
            </li>
            <li className="flex justify-between border-t border-line pt-1 font-medium">
              <span>= Allocatable to caps</span>
              <span className="num">{b.expectedIncome === null ? "—" : formatINR(b.monthPlan.allocatable)}</span>
            </li>
          </ul>
        ) : (
          <Field className="mt-3" label="Allocated for the month">
            <MoneyInput value={manual} onChange={setManual} />
          </Field>
        )}
      </Card>

      <Card
        title="Category caps"
        action={
          <span className={`num text-sm ${canAssign && leftToAssign < 0 ? "text-bad" : "text-muted"}`}>
            {formatINR(capsTotal)} assigned{canAssign ? ` · ${formatINR(leftToAssign)} left` : ""}
          </span>
        }
      >
        <div className="mb-3 flex flex-wrap gap-2">
          <Button variant="soft" onClick={suggest} disabled={!Object.keys(b.suggestions).length}>
            Suggest from 3-month average
          </Button>
          <Button variant="outline" onClick={distributeEvenly}>
            Distribute remaining evenly
          </Button>
          <Button variant="outline" onClick={() => copy.mutate()}>
            Copy last month
          </Button>
        </div>
        <ul className="divide-y divide-line">
          {active.map((c) => {
            const d = draft[c.id];
            const st = statusById.get(c.id);
            return (
              <li key={c.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-2 sm:grid-cols-[1fr_160px_auto]">
                <div className="min-w-0">
                  <p className="truncate text-sm">
                    {c.icon} {c.name} <span className="text-xs text-muted">· {c.block}</span>
                  </p>
                  {st && (
                    <div className="mt-1 flex items-center gap-2">
                      <Bar bps={st.usedBps} className="max-w-48" />
                      <span className="num text-xs text-muted">{formatINR(st.spent)} spent</span>
                    </div>
                  )}
                  {!st && b.suggestions[c.id] !== undefined && <p className="text-xs text-muted">avg {formatINR(b.suggestions[c.id] ?? 0)}/mo</p>}
                </div>
                <MoneyInput value={d?.capPaise ?? null} onChange={(v) => setDraft((x) => ({ ...x, [c.id]: { capPaise: v, rollover: x[c.id]?.rollover ?? false } }))} placeholder="no cap" />
                <label className="col-span-2 flex min-h-11 cursor-pointer items-center gap-2 text-xs text-muted sm:col-span-1">
                  <input className="h-5 w-5" type="checkbox" checked={d?.rollover ?? false} onChange={(e) => setDraft((x) => ({ ...x, [c.id]: { capPaise: x[c.id]?.capPaise ?? null, rollover: e.target.checked } }))} />
                  rollover
                </label>
              </li>
            );
          })}
        </ul>
      </Card>

      <ErrorNote error={save.error ?? copy.error ?? close.error} />
      {!viewer && (
        <div className="flex flex-wrap gap-2">
          <Button className="flex-1" onClick={() => save.mutate()} disabled={save.isPending}>
            Save budget
          </Button>
          {me.data?.user.role === "owner" && !b.plan?.closedAt && (
            <Button variant="outline" onClick={() => confirm(`Close ${formatMonth(b.month)}? Caps roll over and next month is created.`) && close.mutate()}>
              Close month
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function IncomeEditor({ month, rows }: { month: string; rows: BudgetView["incomeRows"] }) {
  const qc = useQueryClient();
  const me = useMe();
  const [who, setWho] = useState(me.data?.user.userId ?? "");
  const [amount, setAmount] = useState<number | null>(null);
  const [kind, setKind] = useState<"salary" | "bonus" | "rent" | "freelance" | "other">("salary");
  const add = useMutation({ mutationFn: () => api.addIncome({ userId: who || null, month, amountPaise: amount ?? 0, kind }), onSuccess: () => (setAmount(null), void qc.invalidateQueries()) });
  const del = useMutation({ mutationFn: (id: string) => api.deleteIncome(id), onSuccess: () => void qc.invalidateQueries() });
  const name = new Map((me.data?.members ?? []).map((m) => [m.id, m.name]));
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.id} className="flex items-center justify-between text-sm">
          <span>
            {name.get(r.userId ?? "") ?? "—"} · {r.kind}
          </span>
          <span className="flex items-center gap-2">
            <span className="num">{formatINR(r.amountPaise)}</span>
            <button className="tap text-muted" aria-label="Remove income" onClick={() => del.mutate(r.id)}>
              ×
            </button>
          </span>
        </div>
      ))}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
        <Select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Earner">
          {(me.data?.members ?? []).map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Select>
        <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label="Income kind">
          {["salary", "bonus", "rent", "freelance", "other"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </Select>
        <MoneyInput value={amount} onChange={setAmount} placeholder="take-home" />
        <Button variant="soft" onClick={() => add.mutate()} disabled={!amount}>
          Add
        </Button>
      </div>
    </div>
  );
}
