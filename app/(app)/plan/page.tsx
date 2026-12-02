"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { api } from "@/lib/api/client";
import { Q } from "@/lib/queries";
import { project, type WhatIf } from "@/lib/money/projection";
import { addMonths, formatMonth, monthsBetween } from "@/lib/money/dates";
import { formatINR } from "@/lib/money/paise";
import { Badge, Button, Card, cx, Empty, ErrorNote, Field, Loading, MoneyInput, PageHeader, Select } from "@/components/ui";
import { SERIES, StackedBalances } from "@/components/charts";
import { FeasibilityBanner } from "@/components/feasibility";
import type { PlanView } from "@/lib/api/types";

export default function PlanPage() {
  const q = useQuery(Q.plan());
  return (
    <>
      <PageHeader title="Long-term plan" help="plan" sub="Where the money ends up at the current pace — and what changes it." />
      <ErrorNote error={q.error} />
      {!q.data ? <Loading variant="chart" /> : <Plan p={q.data} />}
    </>
  );
}

function Plan({ p }: { p: PlanView }) {
  const qc = useQueryClient();
  const [w, setW] = useState<WhatIf>({});
  const [extra, setExtra] = useState<number | null>(null);
  const [extraFund, setExtraFund] = useState(p.input.funds[0]?.id ?? "");
  const [income, setIncome] = useState<number | null>(null);
  const [incomeSign, setIncomeSign] = useState<1 | -1>(1);
  const active = Object.keys(w).length > 0;
  const result = useMemo(() => (active ? project(p.input, w) : p.baseline), [p, w, active]);
  // stable color per fund id (entity, not rank)
  const colorOf = new Map([...p.input.funds.map((f) => f.id), ...p.chits.map((c) => c.id)].map((id, i) => [id, SERIES[i % 8] as string]));
  const plotted = p.input.funds.filter((f) => f.savedPaise > 0 || f.pmPaise > 0);
  const chits = p.chits.filter((c) => c.balances.some((b) => b > 0));
  const series = [...plotted.map((f) => ({ key: f.id, label: f.name })), ...chits.map((c) => ({ key: c.id, label: `${c.name} (chit)` }))];

  // chits follow their fixed schedule (not the what-if); they sit on the required line too, so the gap stays the goals' gap
  const chartData = result.points.map((pt, k) => ({
    month: pt.month,
    ...Object.fromEntries(plotted.map((f) => [f.id, pt.balances[f.id] ?? 0])),
    ...Object.fromEntries(chits.map((c) => [c.id, c.balances[k] ?? 0])),
    required: plotted.reduce((a, f) => a + (pt.required[f.id] ?? 0), 0) + chits.reduce((a, c) => a + (c.balances[k] ?? 0), 0),
  }));

  const apply = useMutation({
    mutationFn: async () => {
      for (const [id, months] of Object.entries(w.pushMonths ?? {})) {
        const f = p.funds.find((x) => x.id === id);
        if (f?.targetDate && months) await api.updateFund(id, { targetDate: `${addMonths(f.targetDate.slice(0, 7), months)}${f.targetDate.slice(7)}` });
      }
      for (const id of w.dropFundIds ?? []) await api.updateFund(id, { status: "paused" });
    },
    onSuccess: () => (setW({}), void qc.invalidateQueries()),
  });

  return (
    <div className="space-y-4">
      {p.feasibility ? <FeasibilityBanner f={p.feasibility} /> : <p className="rounded-[var(--r-lg)] bg-warn-soft p-4 text-sm text-warn">Income not yet entered — feasibility can’t be checked. <Link className="underline" href="/budget">Add income</Link></p>}

      <Card title={active ? "Projected balances — what-if applied" : "Projected balances (24 months)"} action={active ? <Badge tone="accent">what-if</Badge> : null}>
        {series.length === 0 ? (
          <Empty title="Nothing to project yet">Funds need a balance or a few months of contributions.</Empty>
        ) : (
          <StackedBalances data={chartData} series={series.map((s) => ({ ...s, color: colorOf.get(s.key) ?? "var(--series-1)" }))} requiredKey="required" />
        )}
        <ul className="mt-3 space-y-0.5 text-xs text-muted">
          {result.assumptions.map((a) => (
            <li key={a}>· {a}</li>
          ))}
          {chits.length > 0 && <li>· Chits: today’s balance, then one payment a month from next month until all months are paid, then held flat (the payout is not drawn). What-if does not change chits, and the cash figure below does not include chit payments.</li>}
        </ul>
      </Card>

      <Card title="Timeline — target vs projected">
        {p.funds.filter((f) => f.kind !== "chit").length === 0 && p.chits.length === 0 ? (
          <Empty title="No funds" />
        ) : (
          <ul className="space-y-3">
            {p.funds
              .filter((f) => f.kind !== "chit" && f.status === "active")
              .map((f) => {
                const reached = result.reached[f.id] ?? null;
                const slip = result.slippage[f.id] ?? null;
                const target = f.targetDate?.slice(0, 7) ?? null;
                const span = target && reached ? Math.min(60, Math.abs(monthsBetween(target, reached))) : 0;
                return (
                  <li key={f.id} className="text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {f.icon} {f.name}
                      </span>
                      <span className="text-xs text-muted">
                        target {target ? formatMonth(target) : "not yet entered"} · projected {reached ? formatMonth(reached) : f.targetPaise === null ? "—" : "never at this pace"}
                      </span>
                    </div>
                    {slip !== null && (
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-2 flex-1 rounded-full bg-surface-2">
                          <div className={cx("h-2 rounded-full", slip > 0 ? "bg-bad" : "bg-good")} style={{ width: `${Math.max(4, (span / 60) * 100)}%` }} />
                        </div>
                        <Badge tone={slip > 0 ? "bad" : "good"}>{slip > 0 ? `${slip} mo late` : slip < 0 ? `${-slip} mo early` : "on time"}</Badge>
                      </div>
                    )}
                  </li>
                );
              })}
            {p.chits.map((c) => (
              <li key={c.id} className="text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {c.icon} {c.name} <span className="text-muted">· chit</span>
                  </span>
                  <span className="text-xs text-muted">
                    {c.totalPaise === null ? "monthly payment or months not yet entered" : `paid up ${c.paidUpMonth ? formatMonth(c.paidUpMonth) : "—"}`} · payout{" "}
                    {c.payoutMonth ? `${formatMonth(c.payoutMonth)}${c.payoutPaise !== null ? ` · ${formatINR(c.payoutPaise)}` : ""}` : "not yet entered"}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="What-if" action={active && <Button variant="ghost" onClick={() => setW({})}>Reset</Button>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Income change per month">
            <div className="flex gap-2">
              <Select value={String(incomeSign)} onChange={(e) => setIncomeSign(e.target.value === "-1" ? -1 : 1)} aria-label="Increase or decrease">
                <option value="1">+</option>
                <option value="-1">−</option>
              </Select>
              <MoneyInput value={income} onChange={setIncome} />
              <Button variant="soft" onClick={() => setW((x) => ({ ...x, incomeDeltaPaise: (income ?? 0) * incomeSign }))}>
                Try
              </Button>
            </div>
          </Field>
          <Field label="Extra per month into a fund">
            <div className="flex gap-2">
              <MoneyInput value={extra} onChange={setExtra} />
              <Select value={extraFund} onChange={(e) => setExtraFund(e.target.value)} aria-label="Fund">
                {p.input.funds.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </Select>
              <Button variant="soft" onClick={() => setW((x) => ({ ...x, extraPmPaise: extra ?? 0, extraToFundId: extraFund }))}>
                Try
              </Button>
            </div>
          </Field>
        </div>
        <ul className="mt-3 divide-y divide-line text-sm">
          {p.input.funds.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>{f.name}</span>
              <span className="flex items-center gap-1">
                <Button variant="ghost" onClick={() => setW((x) => ({ ...x, pushMonths: { ...x.pushMonths, [f.id]: (x.pushMonths?.[f.id] ?? 0) + 3 } }))} disabled={!f.targetMonth}>
                  Push 3 mo{w.pushMonths?.[f.id] ? ` (${w.pushMonths[f.id]})` : ""}
                </Button>
                <Button variant="ghost" onClick={() => setW((x) => ({ ...x, dropFundIds: x.dropFundIds?.includes(f.id) ? x.dropFundIds.filter((d) => d !== f.id) : [...(x.dropFundIds ?? []), f.id] }))}>
                  {w.dropFundIds?.includes(f.id) ? "Restore" : "Drop"}
                </Button>
              </span>
            </li>
          ))}
        </ul>
        {result.points.length > 0 && result.points[result.points.length - 1]?.endingCashPaise !== null && (
          <p className="mt-2 text-sm">
            Cash after 24 months at this plan: <b className="num">{formatINR(result.points[result.points.length - 1]?.endingCashPaise ?? 0)}</b>
          </p>
        )}
        <Button className="mt-3" disabled={!active || apply.isPending} onClick={() => apply.mutate()}>
          Apply date pushes and drops
        </Button>
        <p className="mt-1 text-xs text-muted">Nothing is saved until Apply. Income and extra-per-month what-ifs are for exploring only.</p>
      </Card>
    </div>
  );
}
