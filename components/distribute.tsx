"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api/client";
import { useUI } from "@/lib/ui-store";
import { formatINR } from "@/lib/money/paise";
import { Button, Empty, ErrorNote, Field, MoneyInput, Sheet } from "./ui";

export function DistributeSheet({ onClose, initial }: { onClose: () => void; initial?: number }) {
  const qc = useQueryClient();
  const showToast = useUI((s) => s.showToast);
  const [amount, setAmount] = useState<number | null>(initial ?? null);
  const preview = useQuery({ queryKey: ["distribute", amount], queryFn: () => api.distribute(amount ?? 0, false), enabled: !!amount && amount > 0 });
  const commit = useMutation({ mutationFn: () => api.distribute(amount ?? 0, true), onSuccess: (r) => (showToast(r.summary), void qc.invalidateQueries(), onClose()) });
  return (
    <Sheet open onClose={onClose} title="Send money through the waterfall">
      <p className="mb-3 text-sm text-muted">Order: sinking funds due within 3 months → emergency fund → goals by priority → longest-horizon fund. Each fund’s monthly cap is respected.</p>
      <Field label="Amount">
        <MoneyInput value={amount} onChange={setAmount} autoFocus />
      </Field>
      {preview.data && (
        <div className="mt-3 rounded-[var(--r-md)] bg-surface-2 p-3 text-sm">
          <p className="font-medium">{preview.data.summary}</p>
          <ul className="mt-2 space-y-1">
            {preview.data.contributions.map((c) => (
              <li key={c.fundId + c.step} className="flex justify-between">
                <span>
                  {c.fundName} <span className="text-xs text-muted">({c.step.replace("_", " ")})</span>
                </span>
                <span className="num">{formatINR(c.amountPaise)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {preview.data && preview.data.contributions.length === 0 && <Empty title="No fund can take it">Every active fund is at target or capped this month.</Empty>}
      <ErrorNote error={preview.error ?? commit.error} />
      <Button className="mt-3 w-full" disabled={!preview.data?.contributions.length || commit.isPending} onClick={() => commit.mutate()}>
        Commit
      </Button>
    </Sheet>
  );
}
