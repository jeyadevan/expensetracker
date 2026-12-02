"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api/client";
import { Q } from "@/lib/queries";
import { formatMonth, todayIST } from "@/lib/money/dates";
import { formatINR } from "@/lib/money/paise";
import { HORIZON_GUIDE } from "@/lib/money/ladder";
import { Badge, Button, Card, ErrorNote, Field, Input, Loading, MoneyInput, PageHeader, Ring, Select, Sheet } from "@/components/ui";
import type { FundWithMath } from "@/lib/api/types";
import { DistributeSheet } from "@/components/distribute";

const HEALTH = { on_track: ["On track", "good"], at_risk: ["At risk", "warn"], off_track: ["Off track", "bad"], done: ["Done", "good"], no_target: ["No target", "neutral"] } as const;
const KIND_ORDER = ["emergency", "goal", "sinking", "chit", "investment"] as const;
const KIND_LABEL = { emergency: "Emergency", goal: "Long-term goals", sinking: "Sinking funds", chit: "Chits (savings, not spend)", investment: "Investments" };

export default function FundsPage() {
  const q = useQuery(Q.funds());
  const [creating, setCreating] = useState(false);
  const [surplus, setSurplus] = useState(false);
  return (
    <>
      <PageHeader title="Funds" help="funds" sub="Goals, sinking funds, chits and investments — each with required vs actual per month and a dated ETA.">
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setSurplus(true)}>
            Distribute money
          </Button>
          <Button onClick={() => setCreating(true)}>New fund</Button>
        </div>
      </PageHeader>
      <ErrorNote error={q.error} />
      {!q.data ? (
        <Loading variant="cards" />
      ) : (
        <div className="space-y-6">
          {KIND_ORDER.map((k) => {
            const list = q.data.filter((f) => f.kind === k).sort((a, b) => a.priority - b.priority);
            if (!list.length) return null;
            return (
              <section key={k}>
                <h2 className="mb-2 text-sm font-semibold text-muted">{KIND_LABEL[k]}</h2>
                <div className="grid gap-3 md:grid-cols-2">
                  {list.map((f) => (
                    <FundCard key={f.id} f={f} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {creating && <CreateFund onClose={() => setCreating(false)} />}
      {surplus && <DistributeSheet onClose={() => setSurplus(false)} />}
    </>
  );
}

function FundCard({ f }: { f: FundWithMath }) {
  const [label, tone] = HEALTH[f.math.health];
  const isChit = f.kind === "chit";
  return (
    <Link href={`/fund?id=${f.id}`} className="group block rounded-[var(--r-lg)]">
      <Card className="card--link h-full">
        <div className="flex items-start gap-3">
          <Ring bps={isChit ? (f.chitMonthsTotal ? Math.round(((f.chitMonthsPaid ?? 0) * 10_000) / f.chitMonthsTotal) : 0) : f.math.progressBps} tone={tone === "neutral" ? "accent" : tone}>
            <span aria-hidden className="text-base">
              {f.icon}
            </span>
          </Ring>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium">{f.name}</p>
              {f.status !== "active" && <Badge>{f.status}</Badge>}
              {!isChit && <Badge tone={tone}>{label}</Badge>}
              {f.billDueSoon && <Badge tone="warn">bill due soon</Badge>}
            </div>
            <p className="num mt-1 text-lg font-semibold">
              {formatINR(f.savedPaise)}
              <span className="text-sm font-normal text-muted"> {f.targetPaise !== null ? `of ${formatINR(f.targetPaise)}` : isChit ? "paid in" : f.kind === "investment" ? "put in" : "· target not yet entered"}</span>
            </p>
            {isChit ? (
              <p className="text-xs text-muted">
                {f.chitMonthlyPaise ? `${formatINR(f.chitMonthlyPaise)}/month` : "monthly amount not yet entered"}
                {f.chitMonthsTotal ? ` · ${f.chitMonthsPaid ?? 0}/${f.chitMonthsTotal} months` : ""}
                {f.chitStartMonth ? ` · starts ${formatMonth(f.chitStartMonth)}` : ""}
              </p>
            ) : f.targetPaise !== null ? (
              <p className="text-xs text-muted">
                Needs {formatINR(f.math.requiredPm)}/mo · doing {formatINR(f.math.actualPm)}/mo · ETA {f.math.eta ? formatMonth(f.math.eta) : "—"}
                {f.math.slippageMonths ? ` (${f.math.slippageMonths > 0 ? "+" : ""}${f.math.slippageMonths} mo)` : ""}
              </p>
            ) : (
              <p className="text-xs text-muted">{f.note ?? "Set a target and date to get required/month and an ETA."}</p>
            )}
            {f.horizon && <p className="mt-1 text-xs text-muted">Horizon: {HORIZON_GUIDE[f.horizon].label}</p>}
          </div>
        </div>
      </Card>
    </Link>
  );
}

function CreateFund({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"goal" | "sinking" | "emergency" | "chit" | "investment">("goal");
  const [target, setTarget] = useState<number | null>(null);
  const [date, setDate] = useState("");
  const [cap, setCap] = useState<number | null>(null);
  const [priority, setPriority] = useState(5);
  const [chitMonthly, setChitMonthly] = useState<number | null>(null);
  const [chitMonths, setChitMonths] = useState("");
  const m = useMutation({
    mutationFn: () =>
      api.createFund({
        name,
        kind,
        targetPaise: target,
        targetDate: date || null,
        monthlyCapPaise: cap,
        priority,
        inflationBps: kind === "goal" ? 600 : null,
        cadence: kind === "sinking" ? "annual" : "one_off",
        chitMonthlyPaise: kind === "chit" ? chitMonthly : null,
        chitMonthsTotal: kind === "chit" && chitMonths ? Number(chitMonths) : null,
        icon: { goal: "🎯", sinking: "🧺", emergency: "🛟", chit: "🪙", investment: "📈" }[kind],
      }),
    onSuccess: () => (void qc.invalidateQueries(), onClose()),
  });
  return (
    <Sheet open onClose={onClose} title="New fund">
      <div className="grid gap-3">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. School fees" />
        </Field>
        <Field label="Kind">
          <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="goal">Long-term goal (car, house)</option>
            <option value="sinking">Sinking fund (known future bill)</option>
            <option value="emergency">Emergency fund</option>
            <option value="chit">Chit (monthly saving with payout)</option>
            <option value="investment">Investment (mutual fund / SIP)</option>
          </Select>
        </Field>
        {kind === "investment" && <p className="text-sm text-muted">Tracks what you put in, not the current market value. Target and date are optional. Not investment advice.</p>}
        {kind === "chit" ? (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Monthly payment">
              <MoneyInput value={chitMonthly} onChange={setChitMonthly} />
            </Field>
            <Field label="Months in chit">
              <Input inputMode="numeric" value={chitMonths} onChange={(e) => setChitMonths(e.target.value.replace(/\D/g, ""))} />
            </Field>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Target">
                <MoneyInput value={target} onChange={setTarget} />
              </Field>
              <Field label={kind === "sinking" ? "Bill due on" : "Target date"}>
                <Input type="date" value={date} min={todayIST()} onChange={(e) => setDate(e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Monthly cap (optional)">
                <MoneyInput value={cap} onChange={setCap} />
              </Field>
              <Field label="Priority (1 = first)">
                <Input inputMode="numeric" value={priority} onChange={(e) => setPriority(Number(e.target.value.replace(/\D/g, "") || "5"))} />
              </Field>
            </div>
          </>
        )}
        <ErrorNote error={m.error} />
        <Button onClick={() => m.mutate()} disabled={!name || m.isPending}>
          Create
        </Button>
      </div>
    </Sheet>
  );
}
