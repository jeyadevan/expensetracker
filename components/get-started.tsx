"use client";

/**
 * First-run checklist on Home. Every tick is computed from real data (never self-reported),
 * so it can't claim a step is done when it isn't. Hidden per device once dismissed, and
 * gone by itself when every step is done.
 */
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Q } from "@/lib/queries";
import { monthOf, todayIST } from "@/lib/money/dates";
import { useUI } from "@/lib/ui-store";
import { Bar, Card, cx } from "./ui";
import { Icon } from "./icons";
import { useMe } from "./providers";

const KEY = "paisa_getstarted_hidden";

export function GetStarted() {
  const me = useMe();
  const openAdd = useUI((s) => s.openAdd);
  const month = monthOf(todayIST());
  const dash = useQuery(Q.dashboard(month, "all"));
  const funds = useQuery(Q.funds());
  const [hidden, setHidden] = useState(true);
  const [showDone, setShowDone] = useState(false);
  useEffect(() => setHidden(localStorage.getItem(KEY) === "1"), []);

  const role = me.data?.user.role;
  if (hidden || !me.data || !dash.data || !funds.data) return null;
  if (role === "viewer")
    return (
      <p className="card flex flex-wrap items-center justify-between gap-2 px-5 py-2 text-[15px]">
        <span>You can look around but not change anything. The guide explains every screen in plain words.</span>
        <Link href="/guide" data-go="" className="btn btn--secondary">
          Read the guide
        </Link>
      </p>
    );

  const steps: Array<{ id: string; title: string; why: string; done: boolean; href?: string; onClick?: () => void; cta: string }> = [
    { id: "first", title: "Log your first expense", why: "Tap +, pick a category, type the amount, Save.", done: !!me.data.dataRange?.last, onClick: () => openAdd(), cta: "Add expense" },
    { id: "income", title: "Add this month’s income", why: "Paisa needs it to work out what is safe to spend.", done: dash.data.incomeEntered, href: "/budget", cta: "Open Budget" },
    { id: "caps", title: "Set limits for your categories", why: "You get a warning at 80% and again at 100%.", done: dash.data.caps.length > 0, href: "/budget", cta: "Set caps" },
    {
      id: "goal",
      title: "Give one savings goal a target and a date",
      why: "Then Paisa shows what it needs each month and when it arrives.",
      done: funds.data.some((f) => f.kind !== "chit" && f.targetPaise !== null && !!f.targetDate),
      href: "/funds",
      cta: "Open Funds",
    },
    ...(role === "owner"
      ? [{ id: "invite", title: "Invite your partner", why: "One shared ledger; each of you logs on your own phone.", done: me.data.members.length > 1, href: "/household", cta: "Create invite" }]
      : []),
    { id: "pin", title: "Lock the app with a PIN", why: "Money details stay private if someone picks up your phone.", done: me.data.user.hasPin, href: "/settings", cta: "Set PIN" },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const next = steps.find((s) => !s.done);

  return (
    <Card
      className="enter"
      title="Get started"
      action={
        <button
          className="btn btn--secondary !min-h-9 !px-0 text-sm text-muted"
          onClick={() => {
            localStorage.setItem(KEY, "1");
            setHidden(true);
          }}
        >
          Hide
        </button>
      }
    >
      <div className="mb-4 flex items-center gap-3">
        <Bar bps={Math.round((done * 10_000) / steps.length)} className="max-w-56" tone="good" />
        <span className="num text-sm text-muted">
          {done} of {steps.length} done
        </span>
      </div>
      <ol className="divide-y divide-line border-y border-line">
        {steps.map((s, i) => {
          // finished steps fold away so the next one (and Home's figures) stay near the top
          if (s.done && !showDone) return null;
          const isNext = s === next;
          const body = (
            <>
              <span
                aria-hidden
                className={cx(
                  "num grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-medium",
                  s.done ? "bg-good-soft text-good" : isNext ? "bg-ink text-surface" : "border border-line-strong text-muted",
                )}
              >
                {s.done ? <Icon name="check" size={16} /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cx("block", s.done ? "text-muted line-through decoration-line-strong" : "text-ink", isNext && "font-medium")}>
                  {s.title}
                  <span className="sr-only">{s.done ? " (done)" : ""}</span>
                </span>
                {!s.done && <span className="block text-sm text-muted">{s.why}</span>}
              </span>
              {!s.done && (
                <span className={cx("shrink-0 text-sm", isNext ? "font-medium text-ink" : "text-muted")}>
                  <span className="link">{s.cta}</span>
                </span>
              )}
            </>
          );
          const cls = "row-link flex min-h-14 w-full items-center gap-3 px-1 py-2.5 text-left";
          return (
            <li key={s.id} className={s.done ? "reveal" : undefined}>
              {s.done ? (
                <div className={cls.replace("row-link ", "")}>{body}</div>
              ) : s.href ? (
                <Link href={s.href} className={cls}>
                  {body}
                </Link>
              ) : (
                <button className={cls} onClick={s.onClick}>
                  {body}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {done > 0 && (
        <button className="btn btn--secondary !min-h-11 !px-0 text-sm text-muted" aria-expanded={showDone} onClick={() => setShowDone((v) => !v)}>
          {showDone ? "Hide finished steps" : `Show ${done} finished ${done === 1 ? "step" : "steps"}`}
        </button>
      )}
      <p className="mt-1 text-sm text-muted">
        Not sure where something is?{" "}
        <Link href="/guide" className="link text-ink">
          Read the guide
        </Link>
        .
      </p>
    </Card>
  );
}
