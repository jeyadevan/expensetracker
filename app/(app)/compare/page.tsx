"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api/client";
import { addMonths, formatMonth, monthOf, todayIST } from "@/lib/money/dates";
import { formatBps, formatINR } from "@/lib/money/paise";
import type { Block } from "@/lib/money/household";
import { Badge, Card, Empty, ErrorNote, Field, Input, Loading, PageHeader, Segmented, Select } from "@/components/ui";
import { useMe } from "@/components/providers";
import { Sparkline, Waterfall } from "@/components/charts";

const CLS = { new: ["new", "accent"], stopped: ["stopped", "neutral"], spike: ["spike", "bad"], creeping: ["creeping", "warn"], improved: ["improved", "good"], flat: ["flat", "neutral"], up: ["up", "warn"] } as const;

export default function ComparePage() {
  const me = useMe();
  const last = me.data?.dataRange?.last ?? null;
  const [picked, setBase] = useState<string | null>(null);
  // default: the latest month that has data (an empty month compares to nothing)
  const base = picked ?? last ?? addMonths(monthOf(todayIST()), -1);
  const [against, setAgainst] = useState("prev");
  const [custom, setCustom] = useState("");
  const [block, setBlock] = useState<"all" | Block>("all");
  const vs = against === "custom" ? custom : against;
  const q = useQuery({ queryKey: ["compare", base, vs], queryFn: () => api.compare(base, vs), enabled: against !== "custom" || /^\d{4}-\d{2}$/.test(custom) });
  const c = q.data;
  const rows = (c?.rows ?? []).filter((r) => block === "all" || r.block === block);
  return (
    <>
      <PageHeader title="Compare" help="compare" sub="Every change accounted for — contributions sum exactly to the total." />
      <Card className="mb-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Month">
            <Input type="month" value={base} onChange={(e) => e.target.value && setBase(e.target.value)} />
          </Field>
          <Field label="Against">
            <Select value={against} onChange={(e) => setAgainst(e.target.value)}>
              <option value="prev">Previous month</option>
              <option value="yoy">Same month last year</option>
              <option value="avg3">3-month average</option>
              <option value="avg6">6-month average</option>
              <option value="avg12">12-month average</option>
              <option value="custom">Pick a month…</option>
            </Select>
          </Field>
          {against === "custom" && (
            <Field label="Compare month">
              <Input type="month" value={custom} onChange={(e) => setCustom(e.target.value)} />
            </Field>
          )}
        </div>
      </Card>
      <ErrorNote error={q.error} />
      {q.isLoading ? (
        <Loading variant="chart" />
      ) : c ? (
        <div className="space-y-4">
          <Card>
            <p className="text-sm text-muted">
              {formatMonth(c.baseMonth)} vs {/^\d{4}-\d{2}$/.test(String(c.compareMonth)) ? formatMonth(String(c.compareMonth)) : c.compareMonth}
            </p>
            <p className={`num text-3xl font-semibold ${c.totalDelta > 0 ? "text-bad" : c.totalDelta < 0 ? "text-good" : ""}`}>{formatINR(c.totalDelta, { sign: true })}</p>
            <p className="mt-1 text-sm">{c.sentence}</p>
            <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
              {(["commitment", "house", "extra"] as const).map((b) => (
                <div key={b} className="rounded-[var(--r-md)] bg-surface-2 p-2">
                  <p className="text-xs text-muted capitalize">{b === "commitment" ? "Commitments" : b}</p>
                  <p className="num font-medium">{formatINR(c.byBlock[b].delta, { sign: true })}</p>
                </div>
              ))}
            </div>
          </Card>
          {c.baseTotal === 0 && c.compareTotal === 0 ? (
            <Empty title="Nothing logged in either month">{last ? `Latest data is ${formatMonth(last)}.` : "Add expenses to compare."}</Empty>
          ) : (
          <Card title="Where the change came from">
            <Waterfall rows={c.waterfall.slice(0, 12).map((w) => ({ label: w.label, delta: w.delta }))} total={c.totalDelta} />
            {c.waterfall.length > 12 && <p className="mt-1 text-xs text-muted">Showing the 12 largest; the table below has all {c.waterfall.length}.</p>}
          </Card>
          )}
          <Card
            title="By line"
            action={
              <Segmented
                label="Block"
                value={block}
                onChange={setBlock}
                options={[
                  { value: "all", label: "All" },
                  { value: "commitment", label: "Commit." },
                  { value: "house", label: "House" },
                  { value: "extra", label: "Extra" },
                ]}
              />
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="py-1 text-left font-medium">Line</th>
                    <th className="text-right font-medium">This</th>
                    <th className="text-right font-medium">Then</th>
                    <th className="text-right font-medium">Δ</th>
                    <th className="text-right font-medium">Δ%</th>
                    <th className="hidden px-2 font-medium sm:table-cell">12 mo</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const [label, tone] = CLS[r.cls];
                    const catId = r.key.startsWith("cat:") ? r.key.slice(4) : null;
                    return (
                      <tr key={r.key} className="border-t border-line">
                        <td className="py-2">
                          {catId ? (
                            <Link className="hover:underline" href={`/expenses?month=${c.baseMonth}&category=${catId}`}>
                              {r.label}
                            </Link>
                          ) : (
                            r.label
                          )}{" "}
                          <Badge tone={tone}>{label}</Badge>
                        </td>
                        <td className="num text-right">{formatINR(r.base)}</td>
                        <td className="num text-right text-muted">{formatINR(r.compare)}</td>
                        <td className={`num text-right ${r.delta > 0 ? "text-bad" : r.delta < 0 ? "text-good" : ""}`}>{formatINR(r.delta, { sign: true })}</td>
                        <td className="num text-right text-muted">{formatBps(r.deltaBps)}</td>
                        <td className="hidden px-2 sm:table-cell">
                          <Sparkline values={c.sparklines[r.key] ?? []} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}
    </>
  );
}
