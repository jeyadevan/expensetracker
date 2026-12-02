"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Q } from "@/lib/queries";
import { useUI } from "@/lib/ui-store";
import { formatDay, formatMonth } from "@/lib/money/dates";
import { bps, formatBps, formatINR } from "@/lib/money/paise";
import { Bar, Card, Empty, ErrorNote, Loading, PageHeader } from "@/components/ui";
import { ChartFrame, GroupedBars, MonthTrend } from "@/components/charts";
import { MonthPicker } from "@/components/month-picker";

export default function InsightsPage() {
  const { month, setMonth } = useUI();
  const q = useQuery(Q.insights(month));
  const d = q.data;
  const maxHeat = Math.max(1, ...(d?.heat ?? []).flatMap((h) => Object.values(h.byMonth)));
  const catTotal = (d?.categories ?? []).reduce((a, c) => a + c.value, 0);
  return (
    <>
      <PageHeader title="Insights" help="compare" sub="Twelve months ending in the selected month.">
        <MonthPicker value={month} onChange={setMonth} />
      </PageHeader>
      <ErrorNote error={q.error} />
      {!d ? (
        <Loading variant="chart" />
      ) : (
        <div className={q.isPlaceholderData ? "is-refreshing grid gap-4 lg:grid-cols-2" : "grid gap-4 lg:grid-cols-2"} aria-busy={q.isPlaceholderData}>
          <Card className="lg:col-span-2">
            <GroupedBars
              title="Expense vs savings, per month"
              data={d.trend.map((t) => ({ month: t.month, expense: t.expense, saved: t.saved }))}
              series={[
                { key: "expense", label: "Expense (consumed)", color: "var(--series-1)" },
                { key: "saved", label: "Saved (incl. chits)", color: "var(--series-3)" },
              ]}
            />
          </Card>

          <Card>
            <MonthTrend title="Cash out trend" data={d.trend.map((t) => ({ month: t.month, value: t.cashOut }))} label="Cash out" />
          </Card>

          <Card title={`Categories · ${formatMonth(month)}`}>
            {d.categories.length === 0 ? (
              <Empty title="No spend this month" />
            ) : (
              <ul className="space-y-2">
                {d.categories.slice(0, 10).map((c) => (
                  <li key={c.id}>
                    <Link href={`/expenses?month=${month}&category=${c.id}`} className="block text-sm">
                      <div className="mb-1 flex justify-between">
                        <span>
                          {c.icon} {c.name}
                        </span>
                        <span className="num text-muted">
                          {formatINR(c.value)} · {formatBps(bps(c.value, catTotal))}
                        </span>
                      </div>
                      <Bar bps={bps(c.value, d.categories[0]?.value ?? 1)} tone="accent" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <GroupedBars
              title="Needs · wants · EMI · giving & support"
              data={d.trend.map((t) => ({ month: t.month, need: t.need, want: t.want, emi: t.emi, other: t.giving + t.support }))}
              series={[
                { key: "need", label: "Needs", color: "var(--series-1)" },
                { key: "want", label: "Wants", color: "var(--series-2)" },
                { key: "emi", label: "EMI", color: "var(--series-3)" },
                { key: "other", label: "Giving & support", color: "var(--series-4)" },
              ]}
            />
          </Card>

          <Card>
            <ChartFrame title="Savings rate" table={{ head: ["Month", "Savings rate"], rows: d.trend.map((t) => [formatMonth(t.month), t.savingsRateBps === null ? "income not entered" : formatBps(t.savingsRateBps)]) }}>
              {d.trend.every((t) => t.savingsRateBps === null) ? (
                <Empty title="Income not yet entered">Savings rate = (savings + surplus) ÷ income; it needs both earners’ take-home.</Empty>
              ) : (
                <ul className="space-y-1.5">
                  {d.trend
                    .filter((t) => t.savingsRateBps !== null)
                    .map((t) => (
                      <li key={t.month} className="grid grid-cols-[64px_1fr_56px] items-center gap-2 text-xs">
                        <span className="text-muted">{formatMonth(t.month).slice(0, 3)}</span>
                        <Bar bps={t.savingsRateBps} tone={(t.savingsRateBps ?? 0) >= 2_000 ? "good" : "warn"} />
                        <span className="num text-right">{formatBps(t.savingsRateBps)}</span>
                      </li>
                    ))}
                </ul>
              )}
            </ChartFrame>
          </Card>

          <Card>
            <ChartFrame title="Week over week (last 8 weeks)" table={{ head: ["Week of", "Spent"], rows: d.weeks.map((w) => [formatDay(w.week), formatINR(w.value)]) }}>
              <ul className="space-y-1.5">
                {d.weeks.map((w) => (
                  <li key={w.week} className="grid grid-cols-[64px_1fr_88px] items-center gap-2 text-xs">
                    <span className="text-muted">{formatDay(w.week)}</span>
                    <Bar bps={bps(w.value, Math.max(1, ...d.weeks.map((x) => x.value)))} tone="accent" />
                    <span className="num text-right">{formatINR(w.value)}</span>
                  </li>
                ))}
              </ul>
            </ChartFrame>
          </Card>

          <Card title="Top notes this month">
            {d.topNotes.length === 0 ? (
              <Empty title="No notes" />
            ) : (
              <ol className="space-y-1 text-sm">
                {d.topNotes.map((n) => (
                  <li key={n.note} className="flex justify-between">
                    <span className="truncate">{n.note}</span>
                    <span className="num">{formatINR(n.value)}</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          <Card className="lg:col-span-2" title="12-month heatmap (category × month)">
            <div className="overflow-x-auto">
              <table className="text-xs">
                <thead>
                  <tr>
                    <th />
                    {d.months.map((m) => (
                      <th key={m} className="w-10 font-normal text-muted">
                        {formatMonth(m).slice(0, 3)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.heat.map((h) => (
                    <tr key={h.id}>
                      <td className="pr-2 whitespace-nowrap">
                        {h.icon} {h.name}
                      </td>
                      {d.months.map((m) => {
                        const v = h.byMonth[m] ?? 0;
                        const lvl = v === 0 ? 0 : Math.min(5, 1 + Math.floor((v * 5) / (maxHeat + 1)));
                        return (
                          <td key={m} className="p-0.5">
                            <div
                              title={`${h.name}, ${formatMonth(m)}: ${formatINR(v)}`}
                              className="h-6 w-9 rounded"
                              style={{ background: v === 0 ? "var(--surface-2)" : `color-mix(in oklab, var(--series-1) ${lvl * 18}%, var(--surface))` }}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted">Darker = more spend. Hover a cell for the amount; merged categories are counted under their canonical name.</p>
          </Card>
        </div>
      )}
    </>
  );
}
