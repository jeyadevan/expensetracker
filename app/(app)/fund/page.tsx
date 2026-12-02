"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { api } from "@/lib/api/client";
import { formatDay, formatMonth, todayIST } from "@/lib/money/dates";
import { bpsToInput, formatBps, formatINR, parseBps } from "@/lib/money/paise";
import { purchasePlan } from "@/lib/money/emi";
import { HORIZON_GUIDE } from "@/lib/money/ladder";
import { Badge, Button, Card, ErrorNote, Field, Input, Loading, MoneyInput, PageHeader, Stat } from "@/components/ui";
import { GroupedBars } from "@/components/charts";
import { useUI } from "@/lib/ui-store";
import { useMe } from "@/components/providers";
import type { FundDetail } from "@/lib/api/types";

function FundInner() {
  const id = useSearchParams().get("id") ?? "";
  const q = useQuery({ queryKey: ["fund", id], queryFn: () => api.fund(id), enabled: !!id });
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading variant="detail" />;
  return <Detail d={q.data} />;
}

function Detail({ d }: { d: FundDetail }) {
  const f = d.fund;
  const m = d.math;
  const qc = useQueryClient();
  const showToast = useUI((s) => s.showToast);
  const inv = () => void qc.invalidateQueries();
  const [amount, setAmount] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [raid, setRaid] = useState(false);
  const preview = useQuery({ queryKey: ["raid", f.id, amount], queryFn: () => api.raidPreview(f.id, amount ?? 0), enabled: raid && !!amount });
  const contribute = useMutation({
    mutationFn: () => api.contribute(f.id, { amountPaise: raid ? -(amount ?? 0) : (amount ?? 0), contributedOn: todayIST(), reason: reason || null }),
    onSuccess: () => (showToast(raid ? "Withdrawal recorded" : "Contribution added"), setAmount(null), setReason(""), inv()),
  });
  const update = useMutation({ mutationFn: (b: Record<string, unknown>) => api.updateFund(f.id, b), onSuccess: () => (showToast("Saved"), inv()) });
  const router = useRouter();
  const viewer = useMe().data?.user.role === "viewer";
  const remove = useMutation({
    mutationFn: () => api.deleteFund(f.id),
    onSuccess: () => {
      showToast(`${f.name} deleted`);
      qc.removeQueries({ queryKey: ["fund", f.id] });
      inv();
      router.replace("/funds");
    },
  });

  return (
    <>
      <PageHeader title={`${f.icon} ${f.name}`} help="funds" sub={<Link href="/funds" className="text-accent">← All funds</Link>}>
        <div className="flex gap-2">
          {f.status === "active" ? (
            <Button variant="outline" onClick={() => update.mutate({ status: "paused" })}>
              Pause
            </Button>
          ) : (
            <Button variant="outline" onClick={() => update.mutate({ status: "active" })}>
              Resume
            </Button>
          )}
          {f.status !== "done" && (
            <Button variant="outline" onClick={() => update.mutate({ status: "done" })}>
              Mark complete
            </Button>
          )}
        </div>
      </PageHeader>

      <div className="space-y-4">
        <Card>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label="Saved" value={formatINR(f.savedPaise)} sub={f.targetPaise !== null ? `${formatBps(m.progressBps)} of ${formatINR(f.targetPaise)}` : "target not yet entered"} />
            <Stat label="Required / month" value={f.targetPaise !== null ? formatINR(m.requiredPm) : "—"} sub={m.requiredPmReal !== null ? `${formatINR(m.requiredPmReal)} with inflation` : undefined} />
            <Stat label="Actual / month" value={formatINR(m.actualPm)} sub="avg of last 3 complete months" tone={m.health === "on_track" ? "good" : m.health === "at_risk" ? "warn" : m.health === "off_track" ? "bad" : undefined} />
            <Stat label="ETA" value={m.eta ? formatMonth(m.eta) : "—"} sub={f.targetDate ? `target ${formatMonth(f.targetDate.slice(0, 7))}${m.slippageMonths ? ` · ${m.slippageMonths > 0 ? "+" : ""}${m.slippageMonths} mo` : ""}` : "no target date"} />
          </div>
          {f.kind !== "chit" &&
            (d.recurringPm > 0 ? (
              <p className="mt-3 text-sm text-muted">
                Recurring payment in: <span className="num text-ink">{formatINR(d.recurringPm)}/month</span> — Budget sets this aside as committed savings{f.targetPaise !== null ? " (or the required amount, if that is higher)" : ""}.
              </p>
            ) : f.kind === "investment" ? (
              <p className="mt-3 text-sm text-muted">
                No monthly SIP set up yet. Add it under{" "}
                <Link href="/settings" className="text-accent underline">
                  Settings → Recurring
                </Link>{" "}
                as a monthly payment into {f.name}, so Budget sets it aside each month.
              </p>
            ) : null)}
          {d.horizon && (
            <p className="mt-3 text-xs text-muted">
              Horizon {HORIZON_GUIDE[d.horizon].label}: prioritise {HORIZON_GUIDE[d.horizon].characteristic.toLowerCase()}. Not investment advice.
            </p>
          )}
          {f.targetPaise !== null && (
            <div className="mt-3 flex gap-2 text-xs">
              {[25, 50, 75, 100].map((p) => (
                <Badge key={p} tone={m.progressBps >= p * 100 ? "good" : "neutral"}>
                  {p}%
                </Badge>
              ))}
            </div>
          )}
        </Card>

        <Card title="Required vs actual, per month">
          <GroupedBars
            data={d.series.map((s) => ({ month: s.month, actual: s.actual, required: s.required }))}
            series={[
              { key: "actual", label: "Actual", color: "var(--series-1)" },
              { key: "required", label: "Required", color: "var(--series-2)" },
            ]}
          />
        </Card>

        <Card title={raid ? "Withdraw (raid)" : "Add money"} action={<button className="text-xs text-accent" onClick={() => setRaid((r) => !r)}>{raid ? "Add instead" : "Withdraw instead"}</button>}>
          <div className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
            <MoneyInput value={amount} onChange={setAmount} />
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={raid ? "Reason (required)" : "Note (optional)"} />
            <Button variant={raid ? "danger" : "primary"} disabled={!amount || (raid && !reason) || contribute.isPending} onClick={() => contribute.mutate()}>
              {raid ? "Withdraw" : "Add"}
            </Button>
          </div>
          {raid && preview.data && <p className="mt-2 text-sm text-warn">{preview.data.delayMonths === null ? "ETA unknown at the current pace." : `This delays ${f.name} by about ${preview.data.delayMonths} month(s).`}</p>}
          <ErrorNote error={contribute.error} />
        </Card>

        {f.kind === "goal" && <PurchasePanel d={d} onSave={(b) => update.mutate(b)} />}

        <SettingsPanel d={d} onSave={(b) => update.mutate(b)} />

        <Card title="Contributions ledger">
          {d.contributions.length === 0 ? (
            <p className="text-sm text-muted">No contributions yet.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {d.contributions.map((c) => (
                <li key={c.id} className="flex justify-between gap-3 py-2">
                  <span className="min-w-0 truncate">
                    {formatDay(c.contributedOn)} {c.contributedOn.slice(0, 4)} · <span className="text-muted">{c.source}</span> {c.reason && <span className="text-muted">· {c.reason}</span>}
                  </span>
                  <span className={`num shrink-0 ${c.amountPaise < 0 ? "text-bad" : ""}`}>{formatINR(c.amountPaise, { sign: true })}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {!viewer && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-sm">
            <p className="text-muted">Deleting removes this fund, its contributions and any recurring payment into it from every total.</p>
            <Button
              variant="danger"
              disabled={remove.isPending}
              onClick={() => confirm(`Delete ${f.name}? Its ${formatINR(f.savedPaise)} of contributions and any recurring payment into it go too.`) && remove.mutate()}
            >
              {remove.isPending ? "Deleting…" : "Delete fund"}
            </Button>
          </div>
        )}
        <ErrorNote error={remove.error ?? update.error} />
      </div>
    </>
  );
}

/** §5.6 — down payment + EMI + affordability, with a live slider using the same pure function as the server. */
function PurchasePanel({ d, onSave }: { d: FundDetail; onSave: (b: Record<string, unknown>) => void }) {
  const f = d.fund;
  const [price, setPrice] = useState<number | null>(f.purchasePricePaise);
  const [down, setDown] = useState(f.downPaymentBps ?? 2000);
  const [costs, setCosts] = useState<number | null>(f.oneTimeCostsPaise);
  const [rate, setRate] = useState(bpsToInput(f.loanRateBps));
  const [tenure, setTenure] = useState(String(f.loanTenureMonths ?? ""));
  const rateBps = parseBps(rate || "0") ?? 0;
  const plan = useMemo(
    () =>
      price && tenure
        ? purchasePlan({
            purchasePricePaise: price,
            downPaymentBps: down,
            oneTimeCostsPaise: costs ?? 0,
            loanRateBps: rateBps,
            loanTenureMonths: Number(tenure),
            expectedIncomePaise: d.context.incomePaise,
            existingEmiPaise: d.context.existingEmiPaise,
            maxEmiToIncomePct: d.context.maxEmiToIncomePct,
            savingPerMonthPaise: d.math.actualPm > 0 ? d.math.actualPm : undefined,
            savedPaise: f.savedPaise,
          })
        : null,
    [price, down, costs, rateBps, tenure, d.context, d.math.actualPm, f.savedPaise],
  );
  return (
    <Card title="Big-purchase planner">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Field label="Price">
          <MoneyInput value={price} onChange={setPrice} />
        </Field>
        <Field label="One-time costs" hint="registration, insurance, stamp duty…">
          <MoneyInput value={costs} onChange={setCosts} />
        </Field>
        <Field label="Loan rate % p.a.">
          <Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d.]/g, ""))} />
        </Field>
        <Field label="Tenure (months)">
          <Input inputMode="numeric" value={tenure} onChange={(e) => setTenure(e.target.value.replace(/\D/g, ""))} />
        </Field>
      </div>
      <Field className="mt-3" label={`Down payment: ${down / 100}%`}>
        <input type="range" min={0} max={10_000} step={500} value={down} onChange={(e) => setDown(Number(e.target.value))} className="w-full accent-[var(--accent)]" aria-label="Down payment percent" />
      </Field>
      {plan ? (
        <div className="mt-3 rounded-[var(--r-md)] bg-surface-2 p-3 text-sm">
          <p>
            {formatINR(price ?? 0)} at {down / 100}% down = <b>{formatINR(plan.downPayment)}</b> + {formatINR(costs ?? 0)} costs = <b>{formatINR(plan.targetPaise)}</b> to save.
            {plan.monthsToSave !== null ? ` At ${formatINR(d.math.actualPm)}/month you’re there in ${plan.monthsToSave} months.` : " Saving pace not yet established."}
          </p>
          <p className="mt-1">
            The {formatINR(plan.loan)} loan at {rate || 0}% over {tenure} months is an EMI of <b>{formatINR(plan.emi)}</b>
            {plan.emiToIncomeBps !== null ? ` — ${formatBps(plan.emiToIncomeBps)} of income` : ""}. Total interest {formatINR(plan.totalInterest)}.
          </p>
          <p className="mt-1">
            EMIs move from {formatINR(d.context.existingEmiPaise)} to <b>{formatINR(plan.newEmiCap)}</b> a month.
          </p>
          {plan.warnings.map((w) => (
            <p key={w} className="mt-1 text-warn">
              ⚠ {w}
            </p>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted">Enter price and tenure to see the down payment, EMI and the wait.</p>
      )}
      {d.tradeoff && (
        <table className="mt-3 w-full text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th className="text-left font-medium">Down</th>
              <th className="text-right font-medium">To save</th>
              <th className="text-right font-medium">Wait</th>
              <th className="text-right font-medium">EMI</th>
            </tr>
          </thead>
          <tbody>
            {d.tradeoff.map((t) => (
              <tr key={t.downPaymentBps} className="border-t border-line">
                <td>{t.downPaymentBps / 100}%</td>
                <td className="num text-right">{formatINR(t.targetPaise)}</td>
                <td className="num text-right">{t.monthsToSave === null ? "—" : `${t.monthsToSave} mo`}</td>
                <td className="num text-right">{formatINR(t.emi)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Button className="mt-3" variant="soft" disabled={!price} onClick={() => onSave({ purchasePricePaise: price, downPaymentBps: down, oneTimeCostsPaise: costs ?? 0, loanRateBps: rateBps, loanTenureMonths: tenure ? Number(tenure) : null })}>
        Save as this goal’s target
      </Button>
    </Card>
  );
}

function SettingsPanel({ d, onSave }: { d: FundDetail; onSave: (b: Record<string, unknown>) => void }) {
  const f = d.fund;
  const [name, setName] = useState(f.name);
  const [icon, setIcon] = useState(f.icon ?? "");
  const [target, setTarget] = useState<number | null>(f.targetPaise);
  const [date, setDate] = useState(f.targetDate ?? "");
  const [cap, setCap] = useState<number | null>(f.monthlyCapPaise);
  const [priority, setPriority] = useState(String(f.priority));
  const [infl, setInfl] = useState(bpsToInput(f.inflationBps));
  const [chitMonthly, setChitMonthly] = useState<number | null>(f.chitMonthlyPaise);
  const [chitTotal, setChitTotal] = useState(String(f.chitMonthsTotal ?? ""));
  const [payout, setPayout] = useState<number | null>(f.chitExpectedPayoutPaise);
  const [payoutMonth, setPayoutMonth] = useState(f.chitPayoutMonth ?? "");
  const isChit = f.kind === "chit";
  return (
    <Card title="Settings">
      <div className="mb-2 grid grid-cols-[1fr_6rem] gap-2">
        <Field label="Name">
          <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Icon">
          <Input value={icon} maxLength={8} onChange={(e) => setIcon(e.target.value)} />
        </Field>
      </div>
      {isChit ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Field label="Monthly payment">
            <MoneyInput value={chitMonthly} onChange={setChitMonthly} />
          </Field>
          <Field label="Total months">
            <Input inputMode="numeric" value={chitTotal} onChange={(e) => setChitTotal(e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Field label="Expected payout">
            <MoneyInput value={payout} onChange={setPayout} />
          </Field>
          <Field label="Payout month">
            <Input type="month" value={payoutMonth} onChange={(e) => setPayoutMonth(e.target.value)} />
          </Field>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <Field label="Target">
            <MoneyInput value={target} onChange={setTarget} />
          </Field>
          <Field label="Target date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Monthly cap">
            <MoneyInput value={cap} onChange={setCap} />
          </Field>
          <Field label="Priority">
            <Input inputMode="numeric" value={priority} onChange={(e) => setPriority(e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Field label="Inflation % p.a.">
            <Input inputMode="decimal" value={infl} onChange={(e) => setInfl(e.target.value.replace(/[^\d.]/g, ""))} />
          </Field>
        </div>
      )}
      <Button
        className="mt-3"
        variant="soft"
        disabled={!name.trim()}
        onClick={() =>
          onSave({
            name: name.trim(),
            ...(icon.trim() ? { icon: icon.trim() } : {}),
            ...(isChit
              ? { chitMonthlyPaise: chitMonthly, chitMonthsTotal: chitTotal ? Number(chitTotal) : null, chitExpectedPayoutPaise: payout, chitPayoutMonth: payoutMonth || null }
              : { targetPaise: target, targetDate: date || null, monthlyCapPaise: cap, priority: Number(priority || "5"), inflationBps: parseBps(infl || "0") || null }),
          })
        }
      >
        Save settings
      </Button>
    </Card>
  );
}

export default function FundPage() {
  return (
    <Suspense>
      <FundInner />
    </Suspense>
  );
}
