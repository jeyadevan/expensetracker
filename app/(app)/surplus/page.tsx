"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api/client";
import { Q } from "@/lib/queries";
import { useUI } from "@/lib/ui-store";
import { formatMonth } from "@/lib/money/dates";
import { formatBps, formatINR } from "@/lib/money/paise";
import { Badge, Button, Card, cx, Empty, ErrorNote, Loading, Money, PageHeader } from "@/components/ui";
import { MonthPicker } from "@/components/month-picker";
import { DistributeSheet } from "@/components/distribute";
import type { SurplusView } from "@/lib/api/types";

export default function SurplusPage() {
  const { month, setMonth } = useUI();
  const q = useQuery(Q.surplus(month));
  return (
    <>
      <PageHeader title="Surplus" help="surplus" sub="What’s left, and the order to use it in — from your own numbers.">
        <MonthPicker value={month} onChange={setMonth} />
      </PageHeader>
      <ErrorNote error={q.error} />
      {!q.data ? (
        <Loading variant="detail" />
      ) : (
        <div className={q.isPlaceholderData ? "is-refreshing" : undefined} aria-busy={q.isPlaceholderData}>
          <Body v={q.data} />
        </div>
      )}
      {/* SPEC §8 / §11: permanent, non-dismissable */}
      <footer className="mt-6 rounded-[var(--r-md)] border border-line bg-surface-2 p-3 text-xs text-muted" role="note">
        Not investment advice — figures are illustrative. No product is recommended and no return is promised. For anything large, consult a SEBI-registered investment adviser.
      </footer>
    </>
  );
}

function Body({ v }: { v: SurplusView }) {
  const qc = useQueryClient();
  const showToast = useUI((s) => s.showToast);
  const [dist, setDist] = useState(false);
  const state = useMutation({ mutationFn: (x: { id: string; s: "dismissed" | "snoozed" | "converted" }) => api.insightState(x.id, x.s), onSuccess: () => void qc.invalidateQueries({ queryKey: ["surplus"] }) });
  const toGoal = useMutation({
    mutationFn: async (x: { id: string; amount: number }) => {
      await api.createGoal({ month: v.month, type: "save_amount", targetValue: x.amount });
      await api.insightState(x.id, "converted");
    },
    onSuccess: () => (showToast("Added as this month’s savings goal"), void qc.invalidateQueries()),
  });
  const p = v.position;
  return (
    <div className="space-y-4">
      <Card>
        <p className="text-sm text-muted">Left in {formatMonth(v.month)} after savings and every expense</p>
        <p className={cx("num text-4xl font-semibold", (p.surplus ?? 0) < 0 && "text-bad")}>
          <Money paise={p.surplus} />
        </p>
        <p className="mt-1 text-sm text-muted">
          Income <Money paise={p.householdIncome} /> · savings {formatINR(p.committedSavings)} · expense {formatINR(p.expense)} · savings rate {formatBps(p.savingsRateBps)}
        </p>
        {(p.surplus ?? 0) > 0 && (
          <Button className="mt-3" onClick={() => setDist(true)}>
            Send {formatINR(p.surplus ?? 0)} through the waterfall
          </Button>
        )}
        {p.householdIncome === null && (
          <p className="mt-2 text-sm text-warn">
            Income not yet entered, so the surplus can’t be computed. <Link className="underline" href="/budget">Add income</Link>
          </p>
        )}
      </Card>

      <Card title="The ladder" action={<span className="text-xs text-muted">stops where the money runs out</span>}>
        <ol className="space-y-3">
          {v.ladder.rungs.map((r) => (
            <li key={r.n} className="flex gap-3">
              <span className={cx("grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold", r.status === "gap" ? "bg-warn-soft text-warn" : r.status === "ok" ? "bg-good-soft text-good" : "bg-surface-2 text-muted")}>{r.n}</span>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium">
                  {r.title}{" "}
                  <Badge tone={r.status === "gap" ? "warn" : r.status === "ok" ? "good" : "neutral"}>{r.status === "not_entered" ? "not yet entered" : r.status}</Badge>
                  {r.allocatePaise > 0 && <Badge tone="accent">→ {formatINR(r.allocatePaise)}</Badge>}
                </p>
                <ul className="mt-1 space-y-0.5 text-muted">
                  {r.lines.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-muted">
          Avg monthly outflow {formatINR(v.avgOutflow)} (true expense over the last months with data); emergency target {formatINR(v.emergencyTarget)}. Policies and loan facts are edited in <Link className="underline" href="/settings">Settings</Link>.
        </p>
      </Card>

      <Card title="Insight cards" action={<span className="text-xs text-muted">ranked by rupee impact</span>}>
        {v.insights.length === 0 ? (
          <Empty title="No cards for this month">Cards need at least this month’s data; pick a month with entries.</Empty>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {v.insights.map((c) => {
              const fig = c.figures.find((f) => f.paise !== undefined);
              return (
                <div key={c.id} className="rounded-[var(--r-lg)] border border-line p-3">
                  <p className="text-sm font-medium">{c.title}</p>
                  <p className="mt-1 text-sm text-muted">{c.body}</p>
                  <div className="mt-2 flex flex-wrap gap-1 text-xs">
                    {c.figures.map((f) => (
                      <Badge key={f.label} tone="accent">
                        {f.label}: {f.paise !== undefined ? formatINR(f.paise) : formatBps(f.bps ?? null)}
                      </Badge>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {c.action.kind === "goal" || c.action.kind === "fund" ? (
                      c.action.kind === "fund" ? (
                        <Link className="btn btn--secondary" data-go="" href="/funds" onClick={() => state.mutate({ id: c.id, s: "converted" })}>
                          {c.action.label}
                        </Link>
                      ) : (
                        <Button variant="soft" onClick={() => toGoal.mutate({ id: c.id, amount: fig?.paise ?? 0 })} disabled={!fig}>
                          {c.action.label}
                        </Button>
                      )
                    ) : (
                      <Link className="btn btn--secondary" data-go="" href={c.action.kind === "cap" ? "/budget" : "/compare"}>
                        {c.action.label}
                      </Link>
                    )}
                    <Button variant="ghost" onClick={() => state.mutate({ id: c.id, s: "snoozed" })}>
                      Snooze
                    </Button>
                    <Button variant="ghost" onClick={() => state.mutate({ id: c.id, s: "dismissed" })}>
                      Dismiss
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card title="12-month projection">
        <p className="text-sm text-muted">
          Balances, goal dates and the what-if panel live on the <Link href="/plan" className="text-accent underline">Long-term plan</Link> screen, with every assumption listed under the chart.
        </p>
      </Card>
      {dist && <DistributeSheet initial={p.surplus ?? undefined} onClose={() => setDist(false)} />}
    </div>
  );
}
