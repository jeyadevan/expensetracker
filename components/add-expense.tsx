"use client";

/**
 * Add an expense — built for people new to phone apps (PRODUCT.md: both adults log on the spot,
 * one-handed; a parent may look on). One question per screen, in everyday words:
 *   1. What was it for?   (big tiles, recent entries to repeat)
 *   2. How much?          (the UPI-app keypad people already know, then Save)
 *   3. Saved              (a clear confirmation, Undo, Add another)
 * Routine repeat = 3 taps: Add expense → a recent entry → Save. Works offline (IndexedDB queue).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api/client";
import { Q } from "@/lib/queries";
import { submitExpense, undoExpense } from "@/lib/offline/queue";
import { useUI } from "@/lib/ui-store";
import { addDays, formatDay, monthOf, todayIST } from "@/lib/money/dates";
import { divFloor, formatINR } from "@/lib/money/paise";
import type { Category } from "@/lib/api/types";
import { cx, Sheet } from "./ui";
import { Icon } from "./icons";
import { useMe } from "./providers";

type Step = "what" | "amount" | "done";
type Method = "upi" | "cash" | "card";
const METHODS: Array<{ value: Method; label: string }> = [
  { value: "upi", label: "UPI" },
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
];
const GROUPS: Array<{ block: Category["block"]; label: string }> = [
  { block: "house", label: "Everyday" },
  { block: "extra", label: "Now and then" },
  { block: "commitment", label: "Fixed bills" },
];
const METHOD_KEY = "paisa_last_method";

/** "2,500.5" style keypad text ↔ integer paise, without floats */
function textToPaise(t: string): number {
  if (!t) return 0;
  const [r, f = ""] = t.split(".");
  return Number(r || "0") * 100 + Number(f.padEnd(2, "0") || "0");
}
function paiseToText(p: number): string {
  const f = p % 100;
  return `${divFloor(p, 100)}${f ? `.${String(f).padStart(2, "0").replace(/0$/, "")}` : ""}`;
}

export function AddExpenseSheet() {
  const open = useUI((s) => s.addOpen);
  const close = useUI((s) => s.closeAdd);
  const prefill = useUI((s) => s.addPrefill);
  const qc = useQueryClient();
  const me = useMe();
  const today = todayIST();
  const cats = useQuery({ ...Q.categories(), enabled: open });
  const recent = useQuery({ queryKey: ["expenses", "recent"], queryFn: () => api.expenses({ from: addDays(todayIST(), -60) }), enabled: open });
  const dash = useQuery({ queryKey: ["dashboard", monthOf(today), "all"], queryFn: () => api.dashboard(monthOf(today), "all"), enabled: open });

  const [step, setStep] = useState<Step>("what");
  const [back, setBack] = useState(false); // the last step change went backwards
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [when, setWhen] = useState<"today" | "yesterday" | "other">("today");
  const [otherDate, setOtherDate] = useState(today);
  const [method, setMethod] = useState<Method>("upi");
  const [paidBy, setPaidBy] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [note, setNote] = useState("");
  const [planned, setPlanned] = useState(false);
  const [personal, setPersonal] = useState(false);
  const [isPrivate, setPrivate] = useState(false);
  const [allCats, setAllCats] = useState(false);
  const [confirm, setConfirm] = useState<{ code: "OVER_CAP" | "DUPLICATE"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; paise: number; label: string; dateLabel: string; queued: boolean } | null>(null);
  const [undone, setUndone] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);

  const reset = (to: Step = "what", pre?: { categoryId?: string; amountPaise?: number }) => {
    setStep(to);
    setBack(false);
    setCategoryId(pre?.categoryId ?? null);
    setAmount(pre?.amountPaise ? paiseToText(pre.amountPaise) : "");
    setWhen("today");
    setOtherDate(todayIST());
    setPaidBy(null);
    setMore(false);
    setNote("");
    setPlanned(false);
    setPersonal(false);
    setPrivate(false);
    setAllCats(false);
    setConfirm(null);
    setError(null);
    setSaved(null);
    setUndone(false);
  };

  useEffect(() => {
    if (!open) return;
    reset(prefill?.categoryId ? "amount" : "what", prefill ?? undefined);
    const m = localStorage.getItem(METHOD_KEY);
    if (m === "upi" || m === "cash" || m === "card") setMethod(m);
  }, [open, prefill]);

  // a new screen announces itself: focus its question
  useEffect(() => {
    if (open) requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
  }, [step, open]);

  const catById = useMemo(() => new Map((cats.data ?? []).map((c) => [c.id, c])), [cats.data]);
  const usable = useMemo(() => {
    const uses = new Map<string, number>();
    for (const e of recent.data ?? []) uses.set(e.categoryId, (uses.get(e.categoryId) ?? 0) + 1);
    const rank = { house: 0, extra: 1, commitment: 2 } as const;
    return (cats.data ?? [])
      .filter((c) => !c.isArchived && !c.mergedIntoId)
      .sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || rank[a.block] - rank[b.block] || a.sortOrder - b.sortOrder);
  }, [cats.data, recent.data]);
  const top = usable.slice(0, 9);

  // recent entries to repeat: the last three different category + amount pairs typed by hand
  const repeats = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ categoryId: string; amountPaise: number; method: string }> = [];
    for (const e of recent.data ?? []) {
      const c = catById.get(e.categoryId);
      if (!c || c.isArchived || c.mergedIntoId || e.isRecurringInstance) continue;
      const k = `${e.categoryId}:${e.amountPaise}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ categoryId: e.categoryId, amountPaise: e.amountPaise, method: e.paymentMethod });
      if (out.length === 3) break;
    }
    return out;
  }, [recent.data, catById]);

  // amounts often paid for the chosen category (most frequent first)
  const usualAmounts = useMemo(() => {
    if (!categoryId) return [];
    const freq = new Map<number, number>();
    for (const e of recent.data ?? []) if (e.categoryId === categoryId) freq.set(e.amountPaise, (freq.get(e.amountPaise) ?? 0) + 1);
    return [...freq].sort((a, b) => b[1] - a[1] || b[0] - a[0]).slice(0, 3).map(([p]) => p);
  }, [recent.data, categoryId]);

  const cat = categoryId ? catById.get(categoryId) : undefined;
  const paise = textToPaise(amount);
  const date = when === "today" ? today : when === "yesterday" ? addDays(today, -1) : otherDate;
  const closedCap = dash.data?.caps.find((c) => c.categoryId === categoryId && c.state === "closed");
  const others = (me.data?.members ?? []).filter((m) => m.id !== me.data?.user.userId);

  const choose = (id: string, amountPaise?: number, m?: string) => {
    setCategoryId(id);
    setAmount(amountPaise ? paiseToText(amountPaise) : "");
    if (m === "upi" || m === "cash" || m === "card") setMethod(m);
    setConfirm(null);
    setError(null);
    setBack(false);
    setStep("amount");
  };

  const press = (k: string) => {
    setConfirm(null);
    setError(null);
    setAmount((t) => {
      if (k === "back") return t.slice(0, -1);
      if (k === ".") return t.includes(".") ? t : `${t || "0"}.`;
      const [r, f] = t.split(".");
      if (f !== undefined) return f.length >= 2 ? t : t + k;
      if ((r ?? "").length >= 9) return t;
      return t === "0" ? k : t + k;
    });
  };

  const save = async () => {
    if (!categoryId || paise <= 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await submitExpense({
        categoryId,
        amountPaise: paise,
        spentOn: date,
        paymentMethod: method,
        note: note.trim() || null,
        status: planned ? "planned" : "paid",
        split: personal ? "personal" : "shared",
        isPrivate,
        paidByUserId: paidBy,
        confirmOverCap: confirm?.code === "OVER_CAP",
        confirmDuplicate: confirm?.code === "DUPLICATE",
      });
      if (r.status === "needs_confirm") {
        setConfirm({ code: r.code, message: r.message });
        // the question and its answer button must be on screen, not below the fold
        requestAnimationFrame(() => saveRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
        return;
      }
      localStorage.setItem(METHOD_KEY, method);
      navigator.vibrate?.(12); // a short tick in the hand on phones that have it
      setSaved({ id: r.id, paise, label: cat?.name ?? "", dateLabel: when === "today" ? "today" : when === "yesterday" ? "yesterday" : `on ${formatDay(date)}`, queued: r.status === "queued" });
      setStep("done");
      void qc.invalidateQueries();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    if (!saved) return;
    try {
      await undoExpense(saved.id, saved.queued);
      setUndone(true);
      void qc.invalidateQueries();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not undo.");
    }
  };


  return (
    <Sheet open={open} onClose={close} title="Add expense">
      {step === "what" && (
        <div key="what" className={back ? "step-back" : "step-in"}>
          {repeats.length > 0 && (
            <section aria-labelledby="add-again-h" className="mb-6">
              <h3 id="add-again-h" className="label mb-2">
                Add again
              </h3>
              <ul className="divide-y divide-line overflow-hidden rounded-[var(--r-md)] border border-line">
                {repeats.map((r) => {
                  const c = catById.get(r.categoryId);
                  return (
                    <li key={`${r.categoryId}:${r.amountPaise}`}>
                      <button onClick={() => choose(r.categoryId, r.amountPaise, r.method)} className="row-link press flex min-h-14 w-full items-center gap-3 px-4 text-left">
                        <span aria-hidden className="text-2xl leading-none">
                          {c?.icon}
                        </span>
                        <span className="flex-1 text-[17px]">{c?.name}</span>
                        <span className="num text-[17px] font-medium">{formatINR(r.amountPaise)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <h3 ref={headingRef} tabIndex={-1} className="mb-3 text-xl font-medium outline-none">
            What was it for?
          </h3>
          {!allCats ? (
            <>
              <TileGrid cats={top} onPick={(id) => choose(id)} />
              {usable.length > top.length && (
                <button onClick={() => setAllCats(true)} className="btn btn--secondary mt-3 w-full">
                  More categories ({usable.length - top.length})
                </button>
              )}
            </>
          ) : (
            GROUPS.map((g) => {
              const list = usable.filter((c) => c.block === g.block);
              if (!list.length) return null;
              return (
                <section key={g.block} className="mb-5" aria-label={g.label}>
                  <h4 className="label mb-2">{g.label}</h4>
                  <TileGrid cats={list} onPick={(id) => choose(id)} />
                </section>
              );
            })
          )}
          {cats.isLoading && <p className="text-muted">Loading categories…</p>}
        </div>
      )}

      {step === "amount" && cat && (
        <div key="amount" className="step-in">
          <button onClick={() => (setBack(true), setStep("what"))} className="press -ml-1 mb-2 flex min-h-11 items-center gap-2 rounded-[var(--r-sm)] px-1 text-left" aria-label={`For ${cat.name}. Change`}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="text-muted">
              <path d="M10 3 5 8l5 5" />
            </svg>
            <span aria-hidden className="text-2xl leading-none">
              {cat.icon}
            </span>
            <span className="text-[17px] font-medium">{cat.name}</span>
            <span className="ml-1 text-sm text-muted underline decoration-line-strong underline-offset-4">change</span>
          </button>

          <h3 ref={headingRef} tabIndex={-1} className="label mt-2 text-center outline-none">
            How much?
          </h3>
          <p className="text-center" aria-live="polite">
            <span className={cx("figure num inline-block text-[52px]", !amount && "text-muted/60")}>
              ₹{amount ? Number(amount.split(".")[0] || "0").toLocaleString("en-IN") + (amount.includes(".") ? `.${amount.split(".")[1]}` : "") : "0"}
            </span>
            <span className="sr-only">{amount ? `${formatINR(paise)} entered` : "No amount yet"}</span>
          </p>

          {usualAmounts.length > 0 && (
            <div className="mt-2 flex flex-wrap justify-center gap-2" aria-label="Usual amounts">
              {usualAmounts.map((p) => (
                <button key={p} onClick={() => setAmount(paiseToText(p))} aria-pressed={paise === p} className="chip num">
                  {formatINR(p)}
                </button>
              ))}
            </div>
          )}

          <div className="mt-4 grid grid-cols-3 gap-2" role="group" aria-label="Keypad">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"].map((k) => (
              <button key={k} onClick={() => press(k)} className="key num grid h-14 place-items-center text-[24px]" aria-label={k === "back" ? "Delete last digit" : k === "." ? "Decimal point" : k}>
                {k === "back" ? (
                  <svg width="26" height="20" viewBox="0 0 26 20" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
                    <path d="M8 2h15a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H8l-6-8z" />
                    <path d="m12 7 6 6M18 7l-6 6" />
                  </svg>
                ) : (
                  k
                )}
              </button>
            ))}
          </div>

          <dl className="mt-4 space-y-3">
            <ChoiceRow label="When">
              {(["today", "yesterday", "other"] as const).map((w) => (
                <button key={w} onClick={() => setWhen(w)} aria-pressed={when === w} className="chip">
                  {w === "today" ? "Today" : w === "yesterday" ? "Yesterday" : when === "other" ? formatDay(otherDate) : "Earlier"}
                </button>
              ))}
            </ChoiceRow>
            {when === "other" && (
              <div className="reveal pl-[88px]">
                <label className="sr-only" htmlFor="add-date">
                  Date
                </label>
                <input id="add-date" type="date" value={otherDate} max={today} onChange={(e) => e.target.value && setOtherDate(e.target.value)} className="field" />
              </div>
            )}
            <ChoiceRow label="Paid with">
              {METHODS.map((m) => (
                <button key={m.value} onClick={() => setMethod(m.value)} aria-pressed={method === m.value} className="chip">
                  {m.label}
                </button>
              ))}
            </ChoiceRow>
            {others.length > 0 && (
              <ChoiceRow label="Paid by">
                <button onClick={() => setPaidBy(null)} aria-pressed={paidBy === null} className="chip">
                  Me
                </button>
                {others.map((m) => (
                  <button key={m.id} onClick={() => setPaidBy(m.id)} aria-pressed={paidBy === m.id} className="chip">
                    {m.name.split(" ")[0]}
                  </button>
                ))}
              </ChoiceRow>
            )}
          </dl>

          {!more ? (
            <button onClick={() => setMore(true)} className="mt-3 flex min-h-11 items-center gap-2 text-[15px] text-muted hover:text-ink" aria-expanded={false}>
              <Icon name="plus" size={16} />
              <span className="underline decoration-line-strong underline-offset-4">Add a note or more details</span>
            </button>
          ) : (
            <div className="reveal mt-4 space-y-3 rounded-[var(--r-md)] bg-surface-2 p-3">
              <label className="flex flex-col gap-1.5">
                <span className="label">Note</span>
                <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className="field" placeholder="What was it? e.g. Ration shop" />
              </label>
              <Check checked={planned} onChange={setPlanned} label="Not paid yet" hint="Planned — shows as ○ pending" />
              <Check checked={personal} onChange={setPersonal} label="Only for me" hint="Kept out of the shared category limits" />
              <Check checked={isPrivate} onChange={setPrivate} label="Hide the note from others" hint="The amount still counts" />
            </div>
          )}

          {(closedCap || confirm) && (
            <p role="alert" className={cx("mt-4 rounded-[var(--r-md)] px-4 py-3 text-[15px]", confirm?.code === "DUPLICATE" ? "bg-warn-soft text-warn" : "bg-bad-soft text-bad")}>
              {confirm?.code === "DUPLICATE"
                ? `You added ${formatINR(paise)} for ${cat.name} a few minutes ago. Add it again?`
                : closedCap
                  ? `${cat.name} is over its limit this month (${formatINR(closedCap.spent)} of ${formatINR(closedCap.effectiveCap)}). You can still save it.`
                  : `${cat.name} is over its limit this month. You can still save it.`}
            </p>
          )}
          {error && (
            <p role="alert" className="mt-4 rounded-[var(--r-md)] bg-bad-soft px-4 py-3 text-[15px] text-bad">
              {error}
            </p>
          )}

          <button ref={saveRef} onClick={save} disabled={paise <= 0 || busy} className="btn btn--primary mt-4 w-full !min-h-14 text-[17px]">
            {busy ? "Saving…" : paise <= 0 ? "Type the amount" : confirm?.code === "DUPLICATE" ? "Yes, add it again" : confirm?.code === "OVER_CAP" ? `Save anyway · ${formatINR(paise)}` : `Save ${formatINR(paise)}`}
          </button>
        </div>
      )}

      {step === "done" && saved && (
        <div key="done" className="step-in py-2 text-center">
          <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden className="done-mark mx-auto">
            <circle cx="36" cy="36" r="34" className="done-mark__ring" />
            <path d="M22 37.5 31.5 47 50 27" className="done-mark__tick" />
          </svg>
          <h3 ref={headingRef} tabIndex={-1} className="mt-4 text-2xl font-medium outline-none">
            {undone ? "Removed" : "Saved"}
          </h3>
          <p className="mt-1 text-[17px]">{undone ? `${formatINR(saved.paise)} for ${saved.label} was taken out again.` : `${formatINR(saved.paise)} for ${saved.label}, ${saved.dateLabel}.`}</p>
          {saved.queued && !undone && <p className="mt-2 text-[15px] text-muted">You’re offline. It is kept on this phone and will be sent when you’re back online.</p>}
          {error && <p className="mt-2 text-[15px] text-bad">{error}</p>}
          <div className="mt-6 grid gap-2">
            <button onClick={() => reset("what")} className="btn btn--primary w-full !min-h-14 text-[17px]">
              Add another expense
            </button>
            <button onClick={close} className="btn btn--secondary w-full !min-h-12 text-[17px] no-underline">
              Done
            </button>
          </div>
          {!undone && (
            <button onClick={undo} className="mt-2 min-h-11 text-[15px] text-muted underline decoration-line-strong underline-offset-4 hover:text-ink">
              Undo — I added this by mistake
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}

function TileGrid({ cats, onPick }: { cats: Category[]; onPick: (id: string) => void }) {
  return (
    <ul className="grid grid-cols-3 gap-2">
      {cats.map((c) => (
        <li key={c.id}>
          <button onClick={() => onPick(c.id)} className="tile press flex h-[88px] w-full flex-col items-center justify-center gap-1.5 px-1">
            <span aria-hidden className="text-[28px] leading-none">
              {c.icon}
            </span>
            <span className="line-clamp-2 text-center text-[14px] leading-tight">{c.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function ChoiceRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[80px_1fr] items-center gap-2">
      <dt className="label">{label}</dt>
      <dd className="flex flex-wrap gap-2">{children}</dd>
    </div>
  );
}

function Check({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-5 w-5 shrink-0" />
      <span>
        <span className="block text-[15px]">{label}</span>
        <span className="block text-sm text-muted">{hint}</span>
      </span>
    </label>
  );
}
