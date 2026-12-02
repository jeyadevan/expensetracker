"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api/client";
import { Q } from "@/lib/queries";
import { useUI } from "@/lib/ui-store";
import { addMonths, formatMonth, monthsRange } from "@/lib/money/dates";
import { formatINR } from "@/lib/money/paise";
import { GOAL_LABELS, type MonthGoalType } from "@/lib/money/goals";
import { Badge, Button, Card, cx, Empty, ErrorNote, Field, Input, Loading, MoneyInput, PageHeader, Ring, Select } from "@/components/ui";
import { MonthPicker } from "@/components/month-picker";
import type { GoalsView } from "@/lib/api/types";

const TEMPLATES: Array<{ type: MonthGoalType; label: string; hint: string }> = [
  { type: "save_amount", label: "Save ₹X this month", hint: "net fund contributions (chits count)" },
  { type: "cap_category", label: "Keep a category under ₹X", hint: "e.g. Eating Out under ₹2,000" },
  { type: "reduce_vs_avg", label: "Cut a category X% vs 3-month avg", hint: "e.g. Petrol −15%" },
  { type: "no_spend_days", label: "X no-spend days", hint: "days with zero expenses" },
  { type: "log_streak", label: "Log something every day", hint: "days logged = days elapsed" },
];

const money = (t: MonthGoalType) => t === "save_amount" || t === "cap_category" || t === "reduce_vs_avg";

export default function GoalsPage() {
  const { month, setMonth } = useUI();
  const q = useQuery(Q.goals(month));
  const cats = useQuery(Q.categories());
  const catName = new Map((cats.data ?? []).map((c) => [c.id, `${c.icon} ${c.name}`]));
  return (
    <>
      <PageHeader title="Monthly goals" help="goals" sub="One measurable target per month, evaluated automatically — no self-reporting.">
        <MonthPicker value={month} onChange={setMonth} />
      </PageHeader>
      <ErrorNote error={q.error} />
      {!q.data ? (
        <Loading variant="cards" />
      ) : (
        <div className={cx("space-y-4", q.isPlaceholderData && "is-refreshing")} aria-busy={q.isPlaceholderData}>
          <GoalList v={q.data} catName={catName} />
          <AddGoal month={month} />
          <History v={q.data} month={month} catName={catName} />
        </div>
      )}
    </>
  );
}

function GoalList({ v, catName }: { v: GoalsView; catName: Map<string, string> }) {
  const qc = useQueryClient();
  const del = useMutation({ mutationFn: api.deleteGoal, onSuccess: () => void qc.invalidateQueries() });
  const toggle = useMutation({ mutationFn: (g: { id: string; carry: boolean }) => api.updateGoal(g.id, { carryForward: g.carry }), onSuccess: () => void qc.invalidateQueries() });
  if (!v.goals.length) return <Empty title={`No goals for ${formatMonth(v.month)}`}>Pick a template below. Goals marked “carry forward” are recreated next month.</Empty>;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {v.goals.map((g) => {
        const p = g.progress;
        const fmt = (n: number) => (money(g.type) ? formatINR(n) : `${n} days`);
        const tone = p.met && g.status !== "missed" ? "good" : p.offPace ? "warn" : "accent";
        return (
          <Card key={g.id}>
            <div className="flex items-center gap-4">
              <Ring bps={p.progressBps} size={64} tone={p.direction === "at_most" && p.value > p.target ? "bad" : tone}>
                {Math.round(p.progressBps / 100)}%
              </Ring>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium">
                  {GOAL_LABELS[g.type]} {g.categoryId && <span className="text-muted">· {catName.get(g.categoryId)}</span>}
                </p>
                <p className="num text-muted">
                  {fmt(p.value)} {p.direction === "at_most" ? "of max" : "of"} {fmt(p.target)}
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {g.status !== "active" ? <Badge tone={g.status === "met" ? "good" : "bad"}>{g.status}</Badge> : <Badge tone={p.offPace ? "warn" : "good"}>{p.offPace ? "off pace" : "on pace"}</Badge>}
                  {g.streak > 1 && <Badge tone="accent">{g.streak} months running</Badge>}
                </div>
              </div>
              <div className="flex flex-col items-end gap-1 text-xs">
                <label className="flex items-center gap-1 text-muted">
                  <input type="checkbox" checked={g.carryForward} onChange={(e) => toggle.mutate({ id: g.id, carry: e.target.checked })} /> carry
                </label>
                <button className="tap text-muted" onClick={() => del.mutate(g.id)} aria-label="Remove goal">
                  ×
                </button>
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function AddGoal({ month }: { month: string }) {
  const qc = useQueryClient();
  const cats = useQuery(Q.categories());
  const [type, setType] = useState<MonthGoalType>("save_amount");
  const [amount, setAmount] = useState<number | null>(null);
  const [n, setN] = useState("10");
  const [categoryId, setCategoryId] = useState("");
  const add = useMutation({
    mutationFn: () => api.createGoal({ month, type, targetValue: type === "save_amount" || type === "cap_category" ? (amount ?? 0) : type === "log_streak" ? 0 : Number(n || "0"), categoryId: categoryId || null }),
    onSuccess: () => (setAmount(null), void qc.invalidateQueries()),
  });
  const needsCat = type === "cap_category" || type === "reduce_vs_avg";
  return (
    <Card title="Add a goal">
      <div className="mb-3 flex flex-wrap gap-2">
        {TEMPLATES.map((t) => (
          <button key={t.type} onClick={() => setType(t.type)} aria-pressed={type === t.type} className="chip text-left">
            {t.label}
          </button>
        ))}
      </div>
      <p className="mb-2 text-xs text-muted">{TEMPLATES.find((t) => t.type === type)?.hint}</p>
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        {needsCat && (
          <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Category">
            <option value="">Pick a category</option>
            {(cats.data ?? [])
              .filter((c) => !c.mergedIntoId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
          </Select>
        )}
        {(type === "save_amount" || type === "cap_category") && <MoneyInput value={amount} onChange={setAmount} />}
        {(type === "reduce_vs_avg" || type === "no_spend_days") && (
          <Field label={type === "reduce_vs_avg" ? "Cut %" : "Days"}>
            <Input inputMode="numeric" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, ""))} />
          </Field>
        )}
        <Button onClick={() => add.mutate()} disabled={add.isPending || (needsCat && !categoryId) || ((type === "save_amount" || type === "cap_category") && !amount)}>
          Add goal
        </Button>
      </div>
      <ErrorNote error={add.error} />
    </Card>
  );
}

function History({ v, month, catName }: { v: GoalsView; month: string; catName: Map<string, string> }) {
  const months = monthsRange(addMonths(month, -11), month);
  const keys = [...new Set(v.history.map((h) => `${h.type}:${h.categoryId ?? ""}`))];
  if (!keys.length) return null;
  return (
    <Card title="Met / missed — last 12 months">
      <div className="overflow-x-auto">
        <table className="text-xs">
          <thead>
            <tr>
              <th className="pr-3 text-left font-medium text-muted">Goal</th>
              {months.map((m) => (
                <th key={m} className="w-7 font-normal text-muted">
                  {formatMonth(m).slice(0, 1)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => {
              const [type, cat] = k.split(":") as [MonthGoalType, string];
              return (
                <tr key={k}>
                  <td className="pr-3 py-1 whitespace-nowrap">
                    {GOAL_LABELS[type]} {cat && <span className="text-muted">{catName.get(cat)}</span>}
                  </td>
                  {months.map((m) => {
                    const h = v.history.find((x) => x.month === m && `${x.type}:${x.categoryId ?? ""}` === k);
                    return (
                      <td key={m} className="text-center">
                        <span
                          title={`${formatMonth(m)}: ${h?.status ?? "no goal"}`}
                          className={cx("inline-block h-5 w-5 rounded", !h && "bg-surface-2", h?.status === "met" && "bg-good", h?.status === "missed" && "bg-bad", h?.status === "active" && "border border-accent")}
                        >
                          <span className="sr-only">{h?.status ?? "none"}</span>
                        </span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">Green = met · red = missed · outlined = in progress</p>
    </Card>
  );
}
