"use client";

import { formatINR } from "@/lib/money/paise";
import type { Feasibility } from "@/lib/money/plan";
import { cx } from "./ui";

/** §5.3 — never just "over": names the shortfall and three computed fixes. */
export function FeasibilityBanner({ f }: { f: Feasibility }) {
  if (f.status === "ok")
    return (
      <div className="rounded-[var(--r-lg)] bg-good-soft p-4 text-sm text-good" role="status">
        Plan fits: {formatINR(f.headroom)} headroom after savings, fixed costs and caps.
      </div>
    );
  return (
    <div className={cx("rounded-[var(--r-lg)] p-4 text-sm", f.status === "infeasible" ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn")} role="alert">
      <p className="font-semibold">{f.status === "infeasible" ? `Plan is short by ${formatINR(f.gap)} a month` : `Plan is tight — only ${formatINR(f.headroom)} headroom (under 5% of income)`}</p>
      <p className="mt-1 text-ink/80">
        Required {formatINR(f.requiredTotal)} = funds + recurring + caps. Any one of these closes the gap{f.status === "tight" ? " to a 5% buffer" : ""}:
      </p>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-ink">
        {f.fixes.map((x, i) => (
          <li key={i}>
            {x.kind === "push_date" &&
              (x.months !== null ? (
                <>
                  Push <b>{x.fundName}</b> by {x.months} month{x.months === 1 ? "" : "s"}
                  {x.newTargetDate ? ` (to ${x.newTargetDate.slice(0, 7)})` : ""} → required drops by {formatINR(x.savesPm)}/month.
                </>
              ) : (
                <>Pausing <b>{x.fundName}</b> frees only {formatINR(x.savesPm)}/month — not enough alone.</>
              ))}
            {x.kind === "reduce_target" && (
              <>
                Reduce <b>{x.fundName}</b>’s target by {formatINR(x.reduceBy)} → saves {formatINR(x.savesPm)}/month{x.covers ? "" : " (partial)"}.
              </>
            )}
            {x.kind === "cut_category" && (
              <>
                Cut {formatINR(x.cutBy)} from <b>{x.name}</b>
                {x.covers ? "" : " (partial — it’s the largest want)"}.
              </>
            )}
          </li>
        ))}
        {f.fixes.length === 0 && <li>Raise income or lower fixed commitments — no dated goal or discretionary cap to adjust.</li>}
      </ol>
    </div>
  );
}
