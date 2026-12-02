"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { Q } from "@/lib/queries";
import { formatMonth } from "@/lib/money/dates";
import { Badge, Button, Card, cx, Empty, ErrorNote, Loading, PageHeader } from "@/components/ui";
import type { Alert } from "@/lib/api/types";

export default function AlertsPage() {
  const qc = useQueryClient();
  const q = useQuery(Q.alerts());
  const mark = useMutation({ mutationFn: (v: { id: string; action: "read" | "dismiss" }) => api.markAlert(v.id, v.action), onSuccess: () => void qc.invalidateQueries({ queryKey: ["alerts"] }) });
  const list = [...(q.data ?? [])].sort((a, b) => Number(!!a.readAt) - Number(!!b.readAt) || b.createdAt.localeCompare(a.createdAt));
  const groups = new Map<string, Alert[]>();
  for (const a of list) {
    const m = a.readAt ? a.createdAt.slice(0, 7) : "unread";
    groups.set(m, [...(groups.get(m) ?? []), a]);
  }
  return (
    <>
      <PageHeader title="Alerts" help="alerts">
        <Button variant="outline" onClick={() => mark.mutate({ id: "all", action: "read" })} disabled={!list.some((a) => !a.readAt)}>
          Mark all read
        </Button>
      </PageHeader>
      <ErrorNote error={q.error} />
      {!q.data ? (
        <Loading variant="list" />
      ) : list.length === 0 ? (
        <Empty title="No alerts">Cap, plan, fund and weekly alerts land here.</Empty>
      ) : (
        <div className="space-y-5">
          {[...groups].map(([g, items]) => (
            <section key={g}>
              <h2 className="mb-2 text-sm font-semibold text-muted">{g === "unread" ? "Unread" : formatMonth(g)}</h2>
              <div className="space-y-2">
                {items.map((a) => {
                  const link = typeof a.payload?.link === "string" ? a.payload.link : null;
                  return (
                    <Card key={a.id} className={cx(!a.readAt && "border-l-4", !a.readAt && (a.severity === "critical" ? "border-l-bad" : a.severity === "warn" ? "border-l-warn" : "border-l-accent"))}>
                      <div className="flex items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone={a.severity === "critical" ? "bad" : a.severity === "warn" ? "warn" : "accent"}>{a.severity === "critical" ? "Critical" : a.severity === "warn" ? "Warning" : "Info"}</Badge>
                            <p className="font-medium">{a.title}</p>
                          </div>
                          <p className="mt-1 text-sm text-muted">{a.body}</p>
                          <p className="mt-1 text-xs text-muted">{new Date(a.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p>
                        </div>
                        <div className="flex shrink-0 flex-col gap-1">
                          {link && (
                            <Link href={link} onClick={() => mark.mutate({ id: a.id, action: "read" })} className="btn btn--secondary" data-go="">
                              Open
                            </Link>
                          )}
                          <Button variant="ghost" onClick={() => mark.mutate({ id: a.id, action: "dismiss" })} aria-label="Dismiss alert">
                            Dismiss
                          </Button>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
