"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api/client";
import { Q } from "@/lib/queries";
import { useUI } from "@/lib/ui-store";
import { formatDay, formatMonth } from "@/lib/money/dates";
import { bps, formatBps, formatINR } from "@/lib/money/paise";
import { GOAL_LABELS } from "@/lib/money/goals";
import { Badge, Bar, Button, Card, cx, Empty, ErrorNote, Loading, Money, Ring, Segmented, Select, HelpLink } from "@/components/ui";
import { GetStarted } from "@/components/get-started";
import { MonthPicker } from "@/components/month-picker";
import { useMe } from "@/components/providers";
import type { Dashboard as D, Category } from "@/lib/api/types";

const PACE = { on_track: { label: "On track", tone: "good" }, at_risk: { label: "At risk", tone: "warn" }, over: { label: "Over pace", tone: "bad" } } as const;

export default function Dashboard() {
  const { month, setMonth, who, setWho } = useUI();
  const me = useMe();
  const q = useQuery(Q.dashboard(month, who));
  const cats = useQuery(Q.categories());
  const catById = new Map((cats.data ?? []).map((c) => [c.id, c]));
  const members = me.data?.members ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <MonthPicker value={month} onChange={setMonth} />
          <HelpLink section="track" />
        </div>
        {members.length > 1 && (
          <Segmented label="Whose view" value={who} onChange={setWho} options={[{ value: "all", label: "Both" }, ...members.map((m) => ({ value: m.id, label: m.name.split(" ")[0] ?? m.name }))]} />
        )}
      </div>
      <GetStarted />
      <ErrorNote error={q.error} />
      {q.data && q.data.position.cashOut === 0 && me.data?.dataRange?.last && me.data.dataRange.last !== month && (
        <div className="card flex flex-wrap items-center justify-between gap-2 px-5 py-2 text-[15px]">
          <span>Nothing logged in {formatMonth(month)} yet. Your latest data is {formatMonth(me.data.dataRange.last)}.</span>
          <Button variant="soft" go onClick={() => setMonth(me.data?.dataRange?.last ?? month)}>
            View {formatMonth(me.data.dataRange.last)}
          </Button>
        </div>
      )}
      {!q.data ? (
        <Loading variant="dashboard" />
      ) : (
        <div className={cx("space-y-4", q.isPlaceholderData && "is-refreshing")} aria-busy={q.isPlaceholderData}>
          <Body d={q.data} catById={catById} />
        </div>
      )}
    </div>
  );
}

function Body({ d, catById }: { d: D; catById: Map<string, Category> }) {
  const a = d.allocation;
  const pace = PACE[a.pace];
  const isCurrent = a.daysLeft > 0 && a.daysElapsed > 0;
  return (
    <>
      {d.pendingReview && <WeeklyCard r={d.pendingReview} />}

      <Card className="enter p-6 md:p-8">
        <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
          <div className="min-w-0">
            <p className="label">{a.allocated > 0 ? "Remaining" : "Spent"} in {formatMonth(d.month)}</p>
            <Link href={`/expenses?month=${d.month}`} className={cx("figure num mt-2 block text-[44px] md:text-[56px]", a.allocated > 0 && a.remaining < 0 && "text-bad")}>
              {formatINR(a.allocated > 0 ? a.remaining : a.spentMtd)}
            </Link>
            <p className="mt-2 text-muted">
              {a.allocated > 0 ? (
                <>
                  of <Money paise={a.allocated} /> {d.allocationSource === "derived" ? "left after savings & fixed costs" : d.allocationSource === "caps" ? "in category caps (income not yet entered)" : "allocated"}
                </>
              ) : (
                "excluding fixed commitments and savings"
              )}
            </p>
          </div>
          {a.allocated > 0 && (
            <div className="flex flex-col gap-2 md:items-end md:border-l md:border-line md:pl-8 md:text-right">
              {isCurrent && (
                <>
                  <p className="label">Safe to spend today</p>
                  <p className="figure num text-[32px]">{formatINR(a.safeToSpendDay)}</p>
                </>
              )}
              <Badge tone={pace.tone} className="self-start md:self-end">{pace.label}</Badge>
            </div>
          )}
        </div>
        {a.allocated > 0 && <Bar className="mt-6" bps={bps(a.spentMtd, a.allocated)} />}
        <div className="mt-3 flex flex-wrap justify-between gap-x-4 text-sm text-muted">
          <span>
            Spent <Money paise={a.spentMtd} /> · {a.daysElapsed}/{a.daysInMonth} days
          </span>
          <span>
            Projected <Money paise={a.projectedEom} />
          </span>
        </div>
        {a.allocated === 0 && (
          <p className="mt-4 text-muted">
            No plan for this month yet.{" "}
            <Link className="link text-ink" href="/budget">
              Set caps or enter income
            </Link>
          </p>
        )}
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Cash out vs expense" action={<Link href="/household" className="link text-sm text-muted">Household</Link>}>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="label">Cash out</p>
              <p className="figure num mt-1 text-[28px]">{formatINR(d.position.cashOut)}</p>
              <p className="text-xs text-muted">left the bank</p>
            </div>
            <div>
              <p className="label">Expense</p>
              <p className="figure num mt-1 text-[28px]">{formatINR(d.position.expense)}</p>
              <p className="text-xs text-muted">consumed</p>
            </div>
          </div>
          <ul className="mt-5 border-t border-line">
            <Row label="Savings (incl. chits)" value={d.position.committedSavings} tone="good" href="/funds" />
            <Row label="Commitments" value={d.position.fixedCommitments} href={`/expenses?month=${d.month}`} />
            <Row label="House" value={d.position.variableSpend} href={`/expenses?month=${d.month}`} />
            <Row label="Extra" value={d.position.extraSpend} href={`/expenses?month=${d.month}`} />
          </ul>
          <div className="mt-4 text-sm">
            {d.position.householdIncome === null ? (
              <p className="text-muted">
                Income not yet entered — savings rate and surplus need it.{" "}
                <Link href="/budget" className="link text-ink">
                  Add income
                </Link>
              </p>
            ) : (
              <p>
                Savings rate <b className="num">{formatBps(d.position.savingsRateBps)}</b> · Surplus <Money paise={d.position.surplus} className={cx("font-semibold", (d.position.surplus ?? 0) < 0 && "text-bad")} />
              </p>
            )}
          </div>
        </Card>

        <Card title="Category caps" action={<Link href="/budget" className="link text-sm text-muted">Edit caps</Link>}>
          {d.caps.length === 0 ? (
            <Empty title="No caps this month">Caps turn the bars on and fire alerts at 80% / 100%.</Empty>
          ) : (
            <ul className="-mx-2">
              {d.caps.slice(0, 8).map((c) => (
                <li key={c.categoryId}>
                  <Link href={`/expenses?month=${d.month}&category=${c.categoryId}`} className="row-link block rounded-[var(--r-sm)] px-2 py-2">
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-[15px]">
                      <span>
                        {c.icon} {c.name} {c.state === "closed" && <Badge tone="bad">closed</Badge>}
                      </span>
                      <span className="num text-muted">
                        {formatINR(c.spent)} / {formatINR(c.effectiveCap)}
                      </span>
                    </div>
                    <Bar bps={c.usedBps} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {d.goals.length > 0 && (
        <Card title="This month's goals" action={<Link href="/goals" className="link text-sm text-muted">All goals</Link>}>
          <div className="flex flex-wrap gap-5">
            {d.goals.map((g) => (
              <Link key={g.id} href="/goals" className="flex items-center gap-3">
                <Ring bps={g.progressBps} tone={g.met ? "good" : g.offPace ? "warn" : "accent"}>
                  {Math.round(g.progressBps / 100)}%
                </Ring>
                <div className="text-sm">
                  <p className="font-medium">{GOAL_LABELS[g.type]}</p>
                  <p className="text-xs text-muted">{g.categoryId ? catById.get(g.categoryId)?.name : g.met ? "met" : g.offPace ? "off pace" : "on pace"}</p>
                </div>
              </Link>
            ))}
          </div>
        </Card>
      )}

      <Card
        title="Latest"
        action={
          <span className="text-xs text-muted">
            ✓ settled <Money paise={d.settled} /> · ○ pending <Money paise={d.pendingSubtotal} />
          </span>
        }
      >
        {d.last5.length === 0 ? (
          <Empty title="Nothing logged this month yet">Tap + to add the first one.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {d.last5.map((e) => {
              const c = catById.get(e.categoryId);
              return (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="truncate">
                    {c?.icon} {e.note || c?.name} <span className="text-xs text-muted">· {formatDay(e.spentOn)}</span>
                  </span>
                  <span className="num shrink-0">
                    {e.status === "planned" ? "○ " : ""}
                    {formatINR(e.amountPaise)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <Link href={`/expenses?month=${d.month}`} data-go="" className="btn btn--secondary mt-1 !px-0">
          All expenses
        </Link>
      </Card>

      <div className="flex flex-wrap gap-2 text-xs text-muted">
        {d.logStreak > 0 && <Badge tone="accent">🔥 {d.logStreak}-day logging streak</Badge>}
        {d.feasibility && d.feasibility.status !== "ok" && (
          <Link href="/plan">
            <Badge tone={d.feasibility.status === "infeasible" ? "bad" : "warn"}>Plan {d.feasibility.status} · gap {formatINR(d.feasibility.gap)}</Badge>
          </Link>
        )}
        {d.unreadAlerts > 0 && (
          <Link href="/alerts">
            <Badge tone="warn">{d.unreadAlerts} unread alerts</Badge>
          </Link>
        )}
      </div>
    </>
  );
}

function Row({ label, value, tone, href }: { label: string; value: number; tone?: "good"; href: string }) {
  return (
    <li>
      <Link href={href} className="row-link flex min-h-11 items-center justify-between border-b border-line text-[15px]">
        <span className="text-muted">{label}</span>
        <span className={cx("num", tone === "good" && "text-good")}>{formatINR(value)}</span>
      </Link>
    </li>
  );
}

function WeeklyCard({ r }: { r: NonNullable<D["pendingReview"]> }) {
  const qc = useQueryClient();
  const funds = useQuery(Q.funds());
  const [fundId, setFundId] = useState("");
  const m = useMutation({ mutationFn: () => api.reviewWeek(r.id, fundId || null), onSuccess: () => qc.invalidateQueries() });
  const details = (r.details ?? {}) as { streak?: number; biggestExpense?: { amountPaise: number; spentOn: string } | null; closedCategoryIds?: string[]; suggestion?: { categoryId: string; cutPaise: number } | null };
  const under = r.variancePaise >= 0;
  return (
    <Card className={cx("border-2", under ? "border-good/40" : "border-warn/50")} title={`Weekly check · ${formatDay(r.weekStart)} – ${formatDay(r.weekEnd)}`} action={<Badge tone={under ? "good" : "warn"}>{under ? `${formatINR(r.variancePaise)} under` : `${formatINR(-r.variancePaise)} over`}</Badge>}>
      <ul className="grid gap-1 text-sm sm:grid-cols-2">
        <li>
          Spent <b className="num">{formatINR(r.spentPaise)}</b> vs plan <span className="num">{formatINR(r.plannedPaise)}</span>
        </li>
        <li>Worst category: {r.topCategoryName ?? "—"}</li>
        <li>Biggest single expense: {details.biggestExpense ? formatINR(details.biggestExpense.amountPaise) : "—"}</li>
        <li>Caps crossed: {details.closedCategoryIds?.length ?? 0}</li>
        {details.suggestion && <li className="sm:col-span-2 text-warn">Suggestion: trim {formatINR(details.suggestion.cutPaise)} from {r.topCategoryName ?? "the top category"} next week.</li>}
        {(details.streak ?? 0) > 1 && <li className="sm:col-span-2 text-good">{details.streak} weeks in a row under plan.</li>}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {under && r.variancePaise > 0 && (
          <Select value={fundId} onChange={(e) => setFundId(e.target.value)} aria-label="Push surplus to fund">
            <option value="">Keep the {formatINR(r.variancePaise)}</option>
            {(funds.data ?? [])
              .filter((f) => f.status === "active" && f.kind !== "chit")
              .map((f) => (
                <option key={f.id} value={f.id}>
                  Push to {f.name}
                </option>
              ))}
          </Select>
        )}
        <Button onClick={() => m.mutate()} disabled={m.isPending}>
          Reviewed
        </Button>
      </div>
    </Card>
  );
}
