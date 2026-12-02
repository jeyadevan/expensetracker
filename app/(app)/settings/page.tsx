"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { signOut } from "next-auth/react";
import { useState, type ReactNode } from "react";
import { api } from "@/lib/api/client";
import { Q } from "@/lib/queries";
import { useUI } from "@/lib/ui-store";
import { bpsToInput, formatINR, parseBps } from "@/lib/money/paise";
import { Badge, Button, Card, ErrorNote, Field, Input, Loading, MoneyInput, PageHeader, Select } from "@/components/ui";
import { useMe } from "@/components/providers";
import type { Settings } from "@/lib/api/types";

export default function SettingsPage() {
  const me = useMe();
  const s = useQuery(Q.settings());
  return (
    <>
      <PageHeader title="Settings" help="settings" sub={me.data?.household?.name}>
        <Button variant="outline" onClick={() => signOut({ redirectTo: "/login" })}>
          Sign out
        </Button>
      </PageHeader>
      {!s.data ? (
        <Loading variant="form" />
      ) : (
        <div className="space-y-4">
          <General s={s.data} />
          <Security />
          <Categories />
          <Payees />
          <Recurring />
          <Policies />
          <Backup />
        </div>
      )}
    </>
  );
}

function General({ s }: { s: Settings }) {
  const qc = useQueryClient();
  const showToast = useUI((x) => x.showToast);
  const me = useMe();
  const [f, setF] = useState({
    warnThreshold: String(s.warnThreshold),
    criticalThreshold: String(s.criticalThreshold),
    dailyReminderAt: s.dailyReminderAt,
    weeklyReviewDay: s.weeklyReviewDay,
    defaultInflation: bpsToInput(s.defaultInflationBps),
    emergencyFundMonths: String(s.emergencyFundMonths),
    maxEmiToIncomePct: String(s.maxEmiToIncomePct),
    theme: s.theme,
    weekStart: me.data?.household?.weekStart ?? "MON",
    loanRate: bpsToInput(s.loanRateBps),
  });
  const [loanBalance, setLoanBalance] = useState<number | null>(s.loanBalancePaise);
  const save = useMutation({
    mutationFn: () =>
      api.updateSettings({
        warnThreshold: Number(f.warnThreshold),
        criticalThreshold: Number(f.criticalThreshold),
        dailyReminderAt: f.dailyReminderAt,
        weeklyReviewDay: f.weeklyReviewDay,
        defaultInflationBps: parseBps(f.defaultInflation) ?? 600,
        emergencyFundMonths: Number(f.emergencyFundMonths),
        maxEmiToIncomePct: Number(f.maxEmiToIncomePct),
        theme: f.theme,
        weekStart: f.weekStart,
        loanBalancePaise: loanBalance,
        loanRateBps: f.loanRate ? parseBps(f.loanRate) : null,
      }),
    onSuccess: () => (showToast("Settings saved"), void qc.invalidateQueries()),
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <Card title="General">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label="Warn at % of cap">
          <Input inputMode="numeric" value={f.warnThreshold} onChange={set("warnThreshold")} />
        </Field>
        <Field label="Critical at % of cap">
          <Input inputMode="numeric" value={f.criticalThreshold} onChange={set("criticalThreshold")} />
        </Field>
        <Field label="Daily reminder">
          <Input type="time" value={f.dailyReminderAt} onChange={set("dailyReminderAt")} />
        </Field>
        <Field label="Weekly review day">
          <Select value={f.weeklyReviewDay} onChange={set("weeklyReviewDay")}>
            {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((d) => (
              <option key={d}>{d}</option>
            ))}
          </Select>
        </Field>
        <Field label="Week starts">
          <Select value={f.weekStart} onChange={set("weekStart")}>
            <option value="MON">Monday</option>
            <option value="SUN">Sunday</option>
          </Select>
        </Field>
        <Field label="Default inflation % p.a.">
          <Input inputMode="decimal" value={f.defaultInflation} onChange={set("defaultInflation")} />
        </Field>
        <Field label="Emergency fund (months)">
          <Input inputMode="numeric" value={f.emergencyFundMonths} onChange={set("emergencyFundMonths")} />
        </Field>
        <Field label="Max EMI % of income">
          <Input inputMode="numeric" value={f.maxEmiToIncomePct} onChange={set("maxEmiToIncomePct")} />
        </Field>
        <Field label="Loan balance (for debt-vs-invest)">
          <MoneyInput value={loanBalance} onChange={setLoanBalance} placeholder="not yet entered" />
        </Field>
        <Field label="Loan rate % p.a.">
          <Input inputMode="decimal" value={f.loanRate} onChange={set("loanRate")} placeholder="not yet entered" />
        </Field>
        <Field label="Theme">
          <Select value={f.theme} onChange={set("theme")}>
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </Select>
        </Field>
      </div>
      <ErrorNote error={save.error} />
      <Button className="mt-3" onClick={() => save.mutate()}>
        Save
      </Button>
    </Card>
  );
}

function Security() {
  const qc = useQueryClient();
  const me = useMe();
  const showToast = useUI((x) => x.showToast);
  const [pin, setPin] = useState("");
  const setP = useMutation({ mutationFn: () => api.setPin(pin), onSuccess: () => (setPin(""), sessionStorage.setItem("paisa_unlocked", "1"), showToast("PIN set"), void qc.invalidateQueries({ queryKey: ["me"] })) });
  const clear = useMutation({ mutationFn: api.clearPin, onSuccess: () => void qc.invalidateQueries({ queryKey: ["me"] }) });
  const [push, setPush] = useState<string | null>(null);
  const enablePush = async () => {
    const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!key) return setPush("Web Push needs NEXT_PUBLIC_VAPID_PUBLIC_KEY (npx web-push generate-vapid-keys).");
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setPush("This browser doesn’t support push.");
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return setPush("Permission denied.");
    const reg = await navigator.serviceWorker.ready;
    const raw = atob(key.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(key.length / 4) * 4, "="));
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) });
    await api.pushSubscribe(sub.toJSON());
    setPush("Push enabled on this device.");
  };
  return (
    <Card title="Security & notifications">
      <div className="flex flex-wrap items-end gap-2">
        <Field label={me.data?.user.hasPin ? "Change 4-digit PIN" : "Set a 4-digit PIN (asked on resume)"}>
          <Input inputMode="numeric" type="password" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
        </Field>
        <Button variant="soft" onClick={() => setP.mutate()} disabled={pin.length !== 4}>
          Save PIN
        </Button>
        {me.data?.user.hasPin && (
          <Button variant="ghost" onClick={() => clear.mutate()}>
            Remove PIN
          </Button>
        )}
        <Button variant="outline" onClick={() => void enablePush().catch((e: unknown) => setPush(e instanceof Error ? e.message : "Push failed"))}>
          Enable push on this device
        </Button>
      </div>
      {push && <p className="mt-2 text-sm text-muted">{push}</p>}
    </Card>
  );
}

function Categories() {
  const qc = useQueryClient();
  const cats = useQuery(Q.categories());
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("🧾");
  const [block, setBlock] = useState<"commitment" | "house" | "extra">("house");
  const [kind, setKind] = useState<"need" | "want" | "emi" | "saving" | "giving" | "support">("need");
  const [from, setFrom] = useState("");
  const [into, setInto] = useState("");
  const inv = () => void qc.invalidateQueries();
  const add = useMutation({ mutationFn: () => api.createCategory({ name, icon, block, kind }), onSuccess: () => (setName(""), inv()) });
  const merge = useMutation({ mutationFn: () => api.mergeCategories(from, into), onSuccess: () => (setFrom(""), setInto(""), inv()) });
  const rename = useMutation({ mutationFn: (v: { id: string; name: string }) => api.updateCategory(v.id, { name: v.name }), onSuccess: inv });
  const archive = useMutation({ mutationFn: (id: string) => api.deleteCategory(id), onSuccess: inv });
  const list = cats.data ?? [];
  const live = list.filter((c) => !c.mergedIntoId && !c.isArchived);
  return (
    <Card title="Categories">
      <ul className="divide-y divide-line text-sm">
        {list.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="w-6">{c.icon}</span>
            <input defaultValue={c.name} className="min-h-11 min-w-36 flex-1 rounded-[var(--r-sm)] bg-transparent px-2 hover:bg-surface-2" onBlur={(e) => e.target.value !== c.name && e.target.value && rename.mutate({ id: c.id, name: e.target.value })} aria-label={`Rename ${c.name}`} />
            <Badge>{c.block}</Badge>
            <Badge>{c.kind}</Badge>
            {c.mergedIntoId && <Badge tone="accent">merged → {list.find((x) => x.id === c.mergedIntoId)?.name}</Badge>}
            {c.aliases.length > 0 && <span className="text-xs text-muted">aka {c.aliases.join(", ")}</span>}
            {!c.mergedIntoId && !c.isArchived && (
              <button
                className="inline-flex min-h-11 items-center px-2 text-xs text-muted underline decoration-line-strong underline-offset-4 hover:text-ink"
                aria-label={`Archive ${c.name}`}
                onClick={() => confirm(`Archive ${c.name}? It stops appearing when you add an expense. Past expenses keep it.`) && archive.mutate(c.id)}
              >
                archive
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-[64px_1fr_1fr_1fr_auto]">
        <Input value={icon} onChange={(e) => setIcon(e.target.value)} aria-label="Icon" />
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New category" />
        <Select value={block} onChange={(e) => setBlock(e.target.value as typeof block)} aria-label="Block">
          <option value="commitment">commitment</option>
          <option value="house">house</option>
          <option value="extra">extra</option>
        </Select>
        <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label="Kind">
          {["need", "want", "emi", "saving", "giving", "support"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </Select>
        <Button variant="soft" onClick={() => add.mutate()} disabled={!name}>
          Add
        </Button>
      </div>
      <div className="mt-4 rounded-[var(--r-md)] bg-surface-2 p-3">
        <p className="mb-2 text-sm font-medium">Merge categories</p>
        <p className="mb-2 text-xs text-muted">History stays; comparison resolves the old category to the new one, so a merge never creates a fake delta. The old name becomes an alias.</p>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Select value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Merge from">
            <option value="">Merge…</option>
            {live.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select value={into} onChange={(e) => setInto(e.target.value)} aria-label="Into">
            <option value="">…into</option>
            {live
              .filter((c) => c.id !== from)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </Select>
          <Button variant="outline" disabled={!from || !into} onClick={() => confirm("Merge these categories? Past months will be restated under the target.") && merge.mutate()}>
            Merge
          </Button>
        </div>
      </div>
      <ErrorNote error={add.error ?? merge.error} />
    </Card>
  );
}

function Payees() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["payees"], queryFn: api.payees });
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"person" | "institution" | "chit" | "lender">("person");
  const add = useMutation({ mutationFn: () => api.createPayee({ name, kind }), onSuccess: () => (setName(""), void qc.invalidateQueries({ queryKey: ["payees"] })) });
  const del = useMutation({ mutationFn: api.deletePayee, onSuccess: () => void qc.invalidateQueries({ queryKey: ["payees"] }) });
  return (
    <Card title="Payees">
      <ListState loading={q.isLoading} empty={(q.data ?? []).length === 0} emptyText="No payees yet. Add the people and institutions you pay regularly.">
        <div className="flex flex-wrap gap-2">
          {(q.data ?? []).map((p) => (
            <span key={p.id} className="inline-flex items-center gap-1 rounded-[var(--r-sm)] bg-surface-2 py-0.5 pr-0.5 pl-3 text-sm">
              {p.name} <span className="text-xs text-muted">{p.kind}</span>
              <button className="tap grid place-items-center rounded-[var(--r-sm)] text-muted hover:text-ink" aria-label={`Remove ${p.name}`} onClick={() => confirm(`Remove the payee ${p.name}?`) && del.mutate(p.id)}>
                ×
              </button>
            </span>
          ))}
        </div>
      </ListState>
      <div className="mt-3 grid grid-cols-[1fr_auto_auto] gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New payee" />
        <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label="Payee kind">
          {["person", "institution", "chit", "lender"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </Select>
        <Button variant="soft" onClick={() => add.mutate()} disabled={!name}>
          Add
        </Button>
      </div>
    </Card>
  );
}

function Recurring() {
  const qc = useQueryClient();
  const showToast = useUI((x) => x.showToast);
  const q = useQuery({ queryKey: ["recurring"], queryFn: api.recurring });
  const cats = useQuery(Q.categories());
  const funds = useQuery(Q.funds());
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [target, setTarget] = useState("");
  const [day, setDay] = useState("1");
  const inv = () => void qc.invalidateQueries();
  const add = useMutation({
    mutationFn: () => api.createRecurring({ label, amountPaise: amount ?? 0, dayOfMonth: Number(day || "1"), ...(target.startsWith("fund:") ? { fundId: target.slice(5) } : { categoryId: target.slice(4) }) }),
    onSuccess: () => (setLabel(""), setAmount(null), inv()),
  });
  const del = useMutation({ mutationFn: api.deleteRecurring, onSuccess: inv });
  const run = useMutation({ mutationFn: api.runRecurring, onSuccess: (r) => (showToast(`Posted ${r.posted} due item(s)`), inv()) });
  const name = (r: { categoryId: string | null; fundId: string | null }) => (r.fundId ? funds.data?.find((f) => f.id === r.fundId)?.name : cats.data?.find((c) => c.id === r.categoryId)?.name) ?? "—";
  return (
    <Card title="Recurring (EMIs, rent, chits)" action={<Button variant="ghost" onClick={() => run.mutate()}>Post due now</Button>}>
      <ListState loading={q.isLoading} empty={(q.data ?? []).length === 0} emptyText="No recurring payments yet. Add rent, EMIs, a SIP or a chit below and each posts itself on its day.">
      <ul className="divide-y divide-line text-sm">
        {(q.data ?? []).map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              {r.label} <span className="text-muted">→ {name(r)} · day {r.dayOfMonth}</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="num">{formatINR(r.amountPaise)}</span>
              <span className="text-xs text-muted">{r.endOn && r.endOn < r.nextRunOn ? "ended" : r.endOn ? `ends ${r.endOn}` : `next ${r.nextRunOn}`}</span>
              <button className="tap text-muted hover:text-ink" aria-label={`Delete ${r.label}`} onClick={() => confirm(`Stop the recurring payment “${r.label}”? Entries it already posted stay.`) && del.mutate(r.id)}>
                ×
              </button>
            </span>
          </li>
        ))}
      </ul>
      </ListState>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_1fr_72px_auto]">
        <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label" />
        <MoneyInput value={amount} onChange={setAmount} />
        <Select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Posts to">
          <option value="">Posts to…</option>
          <optgroup label="Expense category">
            {(cats.data ?? [])
              .filter((c) => !c.mergedIntoId)
              .map((c) => (
                <option key={c.id} value={`cat:${c.id}`}>
                  {c.name}
                </option>
              ))}
          </optgroup>
          <optgroup label="Fund (savings / chit)">
            {(funds.data ?? []).map((f) => (
              <option key={f.id} value={`fund:${f.id}`}>
                {f.name}
              </option>
            ))}
          </optgroup>
        </Select>
        <Input inputMode="numeric" value={day} onChange={(e) => setDay(e.target.value.replace(/\D/g, ""))} aria-label="Day of month" />
        <Button variant="soft" onClick={() => add.mutate()} disabled={!label || !amount || !target}>
          Add
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted">Auto-posts on its day (nightly job) with an “EMI due” alert 2 days before. Fund rules post a contribution, not an expense.</p>
      <ErrorNote error={add.error} />
    </Card>
  );
}

function Policies() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["policies"], queryFn: api.policies });
  const [kind, setKind] = useState<"term_life" | "health" | "personal_accident" | "critical_illness" | "vehicle" | "other">("term_life");
  const [cover, setCover] = useState<number | null>(null);
  const [premium, setPremium] = useState<number | null>(null);
  const [renewal, setRenewal] = useState("");
  const [employer, setEmployer] = useState(false);
  const inv = () => void qc.invalidateQueries();
  const add = useMutation({ mutationFn: () => api.createPolicy({ kind, coverPaise: cover, premiumPaise: premium, renewalOn: renewal || null, isEmployerProvided: employer }), onSuccess: () => (setCover(null), setPremium(null), inv()) });
  const del = useMutation({ mutationFn: api.deletePolicy, onSuccess: inv });
  const has = (k: string) => (q.data ?? []).some((p) => p.kind === k && p.status === "active");
  return (
    <Card title="Insurance policies">
      {q.data && !has("term_life") && <p className="mb-2 rounded-[var(--r-md)] bg-warn-soft p-2 text-sm text-warn">No term life cover recorded — the surplus ladder flags this before any investing.</p>}
      <ListState loading={q.isLoading} empty={false} emptyText="">
      <ul className="divide-y divide-line text-sm">
        {(q.data ?? []).map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              {p.kind.replace("_", " ")} {p.isEmployerProvided && <Badge tone="warn">employer — ends with the job</Badge>}
            </span>
            <span className="flex items-center gap-2 text-muted">
              cover {p.coverPaise ? formatINR(p.coverPaise) : "not yet entered"}
              {p.renewalOn ? ` · renews ${p.renewalOn}` : ""}
              <button className="tap hover:text-ink" aria-label={`Delete ${p.kind.replace("_", " ")} policy`} onClick={() => confirm(`Delete this ${p.kind.replace("_", " ")} policy?`) && del.mutate(p.id)}>
                ×
              </button>
            </span>
          </li>
        ))}
      </ul>
      </ListState>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto_auto]">
        <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label="Policy kind">
          {["term_life", "health", "personal_accident", "critical_illness", "vehicle", "other"].map((k) => (
            <option key={k} value={k}>
              {k.replace("_", " ")}
            </option>
          ))}
        </Select>
        <MoneyInput value={cover} onChange={setCover} placeholder="cover" />
        <MoneyInput value={premium} onChange={setPremium} placeholder="premium" />
        <Input type="date" value={renewal} onChange={(e) => setRenewal(e.target.value)} aria-label="Renewal date" />
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs">
          <input className="h-5 w-5" type="checkbox" checked={employer} onChange={(e) => setEmployer(e.target.checked)} /> employer
        </label>
        <Button variant="soft" onClick={() => add.mutate()}>
          Add
        </Button>
      </div>
    </Card>
  );
}

function Backup() {
  const qc = useQueryClient();
  const me = useMe();
  const [msg, setMsg] = useState<string | null>(null);
  const owner = me.data?.user.role === "owner";
  return (
    <Card title="Backup & export">
      <div className="flex flex-wrap gap-2">
        <a className="btn btn--secondary" href={api.exportUrl("json")}>
          Download JSON backup
        </a>
        <a className="btn btn--secondary" href={api.exportUrl("csv")}>
          Download all expenses (CSV)
        </a>
        {owner && (
          <label className="btn btn--secondary cursor-pointer">
            Restore JSON…
            <input
              type="file"
              accept="application/json"
              className="sr-only"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const r = await api.importBackup(JSON.parse(await file.text()));
                  setMsg(`Imported: ${Object.entries(r.imported).map(([k, v]) => `${k} ${v}`).join(", ")} (existing rows skipped)`);
                  void qc.invalidateQueries();
                } catch (err) {
                  setMsg(err instanceof Error ? err.message : "Import failed");
                }
              }}
            />
          </label>
        )}
      </div>
      {msg && <p className="mt-2 text-sm text-muted">{msg}</p>}
      <p className="mt-2 text-xs text-muted">Backups keep integer paise and row ids, so restoring the same file twice changes nothing.</p>
    </Card>
  );
}

/** A list that is still loading shows its shape; an empty one says so, so neither reads as "nothing here" by mistake. */
function ListState({ loading, empty, emptyText, children }: { loading: boolean; empty: boolean; emptyText: string; children: ReactNode }) {
  if (loading)
    return (
      <div className="skel-wrap space-y-3 py-2" aria-busy="true" aria-label="Loading">
        <div className="skel h-5 w-3/4 rounded-[var(--r-sm)]" />
        <div className="skel h-5 w-1/2 rounded-[var(--r-sm)]" />
      </div>
    );
  if (empty) return <p className="py-2 text-sm text-muted">{emptyText}</p>;
  return <>{children}</>;
}
