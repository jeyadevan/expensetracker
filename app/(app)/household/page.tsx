"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api/client";
import { Q } from "@/lib/queries";
import { useUI } from "@/lib/ui-store";
import { formatBps, formatINR } from "@/lib/money/paise";
import { Badge, Button, Card, ErrorNote, Field, Input, Loading, Money, PageHeader, Select } from "@/components/ui";
import { MonthPicker } from "@/components/month-picker";
import { useMe } from "@/components/providers";

export default function HouseholdPage() {
  const { month, setMonth } = useUI();
  const me = useMe();
  const q = useQuery(Q.household(month));
  const owner = me.data?.user.role === "owner";
  const p = q.data?.position;
  return (
    <>
      <PageHeader title="Household" help="household" sub="Two earners, one ledger. Who paid what, fair share and settle-up.">
        <MonthPicker value={month} onChange={setMonth} />
      </PageHeader>
      <ErrorNote error={q.error} />
      {!q.data || !p ? (
        <Loading variant="cards" />
      ) : (
        <div className={q.isPlaceholderData ? "is-refreshing space-y-4" : "space-y-4"} aria-busy={q.isPlaceholderData}>
          <Card title="What’s actually left">
            <ul className="space-y-1 text-sm">
              <Line label="Household income (both earners)" v={p.householdIncome} />
              <Line label="− Committed savings (funds + chits)" v={p.committedSavings} />
              <Line label="− Fixed commitments" v={p.fixedCommitments} />
              <Line label="− House (variable)" v={p.variableSpend} />
              <Line label="− Extra" v={p.extraSpend} />
              <li className="flex justify-between border-t border-line pt-1 font-semibold">
                <span>= Surplus</span>
                <Money paise={p.surplus} className={(p.surplus ?? 0) < 0 ? "text-bad" : ""} />
              </li>
            </ul>
            <p className="mt-2 text-sm text-muted">
              Cash out {formatINR(p.cashOut)} · Expense {formatINR(p.expense)} · of which chits {formatINR(p.chitSavings)} · Savings rate {formatBps(p.savingsRateBps)}
            </p>
          </Card>

          <div className="grid gap-3 md:grid-cols-2">
            {q.data.people.map((m) => (
              <Card key={m.id} title={<span className="flex items-center gap-2"><span className="inline-block h-3 w-3 rounded-full" style={{ background: m.avatarColor }} />{m.name}</span>} action={<Badge>{m.role}</Badge>}>
                <ul className="space-y-1 text-sm">
                  <li className="flex justify-between">
                    <span className="text-muted">Income</span>
                    {m.incomeEntered ? <span className="num">{formatINR(m.income)}</span> : <span className="text-muted">not yet entered</span>}
                  </li>
                  <Line label="Paid (all)" v={m.paidTotal} />
                  <Line label="Paid toward shared" v={m.paidShared ?? 0} />
                  <Line label="Personal spend" v={m.personalSpend ?? 0} />
                  <Line label="Savings paid in" v={m.savingsPaid} />
                  <Line label="Fair share of shared costs" v={m.fairShare ?? 0} />
                  <li className={`flex justify-between font-medium ${(m.settle ?? 0) < 0 ? "text-bad" : "text-good"}`}>
                    <span>{(m.settle ?? 0) >= 0 ? "Is owed" : "Owes"}</span>
                    <span className="num">{formatINR(Math.abs(m.settle ?? 0))}</span>
                  </li>
                </ul>
              </Card>
            ))}
          </div>
          <p className="text-xs text-muted">Fair share = shared cost × their income ÷ household income (equal split until both incomes are entered). Private lines count in totals; only their notes are hidden.</p>

          <Members />
          {owner && <Invites />}
        </div>
      )}
    </>
  );
}

function Line({ label, v }: { label: string; v: number | null }) {
  return (
    <li className="flex justify-between">
      <span className="text-muted">{label}</span>
      <Money paise={v} />
    </li>
  );
}

function Members() {
  const qc = useQueryClient();
  const me = useMe();
  const owner = me.data?.user.role === "owner";
  const setRole = useMutation({ mutationFn: (v: { id: string; role: "owner" | "member" | "viewer" }) => api.setMemberRole(v.id, v.role), onSuccess: () => void qc.invalidateQueries() });
  const remove = useMutation({ mutationFn: (id: string) => api.removeMember(id), onSuccess: () => void qc.invalidateQueries() });
  return (
    <Card title="Members">
      <ul className="divide-y divide-line text-sm">
        {(me.data?.members ?? []).map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              {m.name} <span className="text-muted">· {m.email}</span>
            </span>
            {owner && m.id !== me.data?.user.userId ? (
              <span className="flex gap-2">
                <Select value={m.role} onChange={(e) => setRole.mutate({ id: m.id, role: e.target.value as "member" })} aria-label={`Role for ${m.name}`}>
                  <option value="owner">owner</option>
                  <option value="member">member</option>
                  <option value="viewer">viewer (read-only)</option>
                </Select>
                <Button variant="ghost" onClick={() => confirm(`Remove ${m.name} from the household?`) && remove.mutate(m.id)}>
                  Remove
                </Button>
              </span>
            ) : (
              <Badge>{m.role}</Badge>
            )}
          </li>
        ))}
      </ul>
      <ErrorNote error={setRole.error ?? remove.error} />
    </Card>
  );
}

function Invites() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["invites"], queryFn: api.invites });
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"member" | "viewer">("member");
  const [link, setLink] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () => api.createInvite({ email: email || null, role }),
    onSuccess: (r) => {
      setLink(`${window.location.origin}${r.path ?? `/join?token=${r.token}`}`);
      void qc.invalidateQueries({ queryKey: ["invites"] });
    },
  });
  const revoke = useMutation({ mutationFn: api.revokeInvite, onSuccess: () => void qc.invalidateQueries({ queryKey: ["invites"] }) });
  return (
    <Card title="Invite">
      <div className="grid gap-2 sm:grid-cols-[2fr_1fr_auto]">
        <Field label="Email (optional — not sent anything; only that Google account can use the link)">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Role">
          <Select value={role} onChange={(e) => setRole(e.target.value as "member" | "viewer")}>
            <option value="member">member</option>
            <option value="viewer">viewer</option>
          </Select>
        </Field>
        <Button className="self-end" onClick={() => create.mutate()}>
          Create link
        </Button>
      </div>
      {link && (
        <div className="mt-3 flex items-center gap-2 rounded-[var(--r-md)] bg-surface-2 p-2 text-sm">
          <code className="min-w-0 flex-1 truncate">{link}</code>
          <Button variant="soft" onClick={() => void navigator.clipboard.writeText(link)}>
            Copy
          </Button>
        </div>
      )}
      {(list.data ?? []).length > 0 && (
        <ul className="mt-3 divide-y divide-line text-sm">
          {list.data?.map((i) => (
            <li key={i.id} className="flex justify-between py-2">
              <span>
                {i.email ?? "anyone with the link"} · {i.role} · expires {i.expiresAt.slice(0, 10)}
              </span>
              <button className="text-muted underline" onClick={() => revoke.mutate(i.id)}>
                revoke
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-sm text-muted">
        Paisa does not email the invite — copy the link and send it yourself (WhatsApp, SMS, email). They open it, sign in with Google and tap Accept. Links expire in 7 days and work once. Make the link from the live site, not localhost, or it only opens on this computer.
      </p>
    </Card>
  );
}
