"use client";

/**
 * One system (taste-skill system.md): one card, one button pair (solid primary + underlined text
 * secondary — the dealt "arrow" look), one field, one radius scale, one link look.
 * Hover / press / focus live in globals.css (ported from the kit's motion.css).
 */
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { divFloor, formatINR } from "@/lib/money/paise";
import type { GuideSectionId } from "@/lib/guide";
import { Icon } from "./icons";
import { PageSkeleton, type SkeletonVariant } from "./skeleton";

export function cx(...c: Array<string | false | null | undefined>) {
  return c.filter(Boolean).join(" ");
}

export function Card({ children, className, title, action, id }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <section id={id} className={cx("card p-5", className)}>
      {(title || action) && (
        <header className="mb-4 flex min-h-6 items-center justify-between gap-3">
          {title && <h2 className="text-base font-medium tracking-normal text-ink">{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

type BtnVariant = "primary" | "ghost" | "outline" | "danger" | "soft";
/**
 * primary → the one filled button of a view. Everything else (outline / soft / ghost) is the
 * secondary: an underlined text link at button height. danger = the secondary in the alarm ink.
 * `go` adds the dealt arrow, for a button that takes you somewhere.
 */
export function Button({ variant = "primary", go, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; go?: boolean }) {
  const v = variant === "primary" ? "btn--primary" : variant === "danger" ? "btn--secondary btn--danger" : "btn--secondary";
  return <button {...p} data-go={go ? "" : undefined} className={cx("btn", v, className)} />;
}

export function LinkButton({ href, children, className, primary }: { href: string; children: ReactNode; className?: string; primary?: boolean }) {
  return (
    <Link href={href} data-go="" className={cx("btn", primary ? "btn--primary" : "btn--secondary", className)}>
      {children}
    </Link>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("flex flex-col gap-1.5", className)}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Input(p: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx("field", p.className)} />;
}

export function Select(p: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cx("field pr-8", p.className)} />;
}

export function Money({ paise, className, sign, compact }: { paise: number | null | undefined; className?: string; sign?: boolean; compact?: boolean }) {
  if (paise === null || paise === undefined) return <span className={cx("text-muted", className)}>not yet entered</span>;
  return <span className={cx("num", className)}>{formatINR(compact ? paise - (paise % 100) : paise, { sign })}</span>;
}

/** State is never colour alone: every tone carries its word, and good/warn/bad a glyph. */
export function Badge({ tone = "neutral", children, className }: { tone?: "neutral" | "good" | "warn" | "bad" | "accent"; children: ReactNode; className?: string }) {
  const t = {
    neutral: "bg-surface-2 text-muted",
    good: "bg-good-soft text-good",
    warn: "bg-warn-soft text-warn",
    bad: "bg-bad-soft text-bad",
    accent: "bg-accent-soft text-accent",
  }[tone];
  const glyph = tone === "good" ? "✓" : tone === "warn" ? "!" : tone === "bad" ? "×" : null;
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-[var(--r-sm)] px-1.5 py-0.5 text-xs font-medium whitespace-nowrap", t, className)}>
      {glyph && (
        <span aria-hidden className="font-semibold">
          {glyph}
        </span>
      )}
      {children}
    </span>
  );
}

/** Horizontal bar; `bps` 0..10000+ (past 100% it clamps and turns to the alarm tone). */
export function Bar({ bps, tone, className }: { bps: number | null; tone?: "good" | "warn" | "bad" | "accent"; className?: string }) {
  const v = Math.max(0, Math.min(10_000, bps ?? 0));
  const t = tone ?? ((bps ?? 0) >= 10_000 ? "bad" : (bps ?? 0) >= 8_000 ? "warn" : "accent");
  const color = { good: "bg-good", warn: "bg-warn", bad: "bg-bad", accent: "bg-ink" }[t];
  return (
    <div className={cx("h-1.5 w-full overflow-hidden rounded-[2px] bg-surface-2", className)} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v / 100)}>
      <div className={cx("h-full rounded-[2px]", color)} style={{ width: `${v / 100}%` }} />
    </div>
  );
}

export function Ring({ bps, size = 56, stroke = 5, tone = "accent", children }: { bps: number; size?: number; stroke?: number; tone?: "accent" | "good" | "warn" | "bad"; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(10_000, bps)) / 10_000;
  const color = { accent: "var(--ink)", good: "var(--good)", warn: "var(--warn)", bad: "var(--bad)" }[tone];
  return (
    <div className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--inset)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeDasharray={c} strokeDashoffset={c * (1 - v)} strokeLinecap="butt" />
      </svg>
      <div className="num absolute inset-0 grid place-items-center text-[13px] font-medium">{children}</div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-[var(--r-md)] border border-dashed border-line-strong px-5 py-8 text-center">
      <p className="font-medium text-ink">{title}</p>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  );
}

/** Segmented control: one indicator that travels by transform (motion.md, tabs). */
export function Segmented<T extends string>({ value, onChange, options, className, label }: { value: T; onChange: (v: T) => void; options: Array<{ value: T; label: ReactNode }>; className?: string; label?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [ind, setInd] = useState<{ x: number; w: number } | null>(null);
  const [jump, setJump] = useState(true);
  useLayoutEffect(() => {
    const el = wrap.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]');
    if (el) setInd({ x: el.offsetLeft, w: el.offsetWidth });
  }, [value, options.length]);
  useEffect(() => {
    const t = window.setTimeout(() => setJump(false), 50);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <div ref={wrap} role="radiogroup" aria-label={label} className={cx("seg inline-flex rounded-[var(--r-sm)] border border-line-strong bg-surface p-1", className)}>
      {ind && <span aria-hidden className="seg__ind" style={{ width: ind.w, transform: `translateX(${ind.x}px)`, transition: jump ? "none" : undefined }} />}
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx("min-h-9 rounded-[calc(var(--r-sm)-1px)] px-3 text-sm font-medium transition-colors duration-[240ms]", value === o.value ? "text-surface" : "text-muted hover:text-ink")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label="Close" className="fade-in absolute inset-0 bg-[rgb(15_30_36/0.42)]" onClick={onClose} />
      <div ref={ref} tabIndex={-1} className="sheet-in safe-bottom relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[var(--r-lg)] border border-line bg-surface p-5 outline-none sm:max-w-lg sm:rounded-[var(--r-lg)]">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-medium">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="tap -mr-2 grid place-items-center rounded-[var(--r-sm)] text-muted hover:text-ink">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "warn" | "bad" }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="label">{label}</span>
      <span className={cx("num text-xl font-medium tracking-tight", tone === "good" && "text-good", tone === "warn" && "text-warn", tone === "bad" && "text-bad")}>{value}</span>
      {sub && <span className="text-xs text-muted">{sub}</span>}
    </div>
  );
}

/** "How this screen works": one tap from any screen to its part of the guide. */
export function HelpLink({ section, className }: { section: GuideSectionId; className?: string }) {
  return (
    <Link href={`/guide#${section}`} className={cx("inline-flex min-h-11 items-center gap-1.5 text-sm text-muted transition-colors duration-150 hover:text-ink", className)}>
      <Icon name="help" size={18} />
      <span className="link">How this screen works</span>
    </Link>
  );
}

export function PageHeader({ title, children, sub, help }: { title: string; sub?: ReactNode; children?: ReactNode; help?: GuideSectionId }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[28px] leading-tight md:text-[32px]">{title}</h1>
        {sub && <p className="mt-1 max-w-[62ch] text-muted">{sub}</p>}
        {help && <HelpLink section={help} className="-mb-2 mt-1" />}
      </div>
      {children}
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-[var(--r-md)] bg-bad-soft px-4 py-3 text-sm text-bad">
      {error instanceof Error ? error.message : String(error)}
    </p>
  );
}

export function Loading({ variant = "page" }: { variant?: SkeletonVariant }) {
  return <PageSkeleton variant={variant} />;
}

const paiseToText = (p: number | null) => (p === null ? "" : `${divFloor(p, 100)}${p % 100 ? `.${String(Math.abs(p % 100)).padStart(2, "0")}` : ""}`);

/**
 * A paise input that accepts "2,100.50" style text and reports integer paise (no floats).
 * Controlled and never remounted, so focus and the caret stay put while typing. It keeps the
 * text as typed ("12." stays "12.") and only takes a new value from outside when the change
 * did not come from this field (a "suggest" button, a reset after save).
 */
export function MoneyInput({ value, onChange, placeholder, id, autoFocus }: { value: number | null; onChange: (p: number | null) => void; placeholder?: string; id?: string; autoFocus?: boolean }) {
  const [text, setText] = useState(() => paiseToText(value));
  const emitted = useRef<number | null>(value);
  useEffect(() => {
    if (value !== emitted.current) {
      emitted.current = value;
      setText(paiseToText(value));
    }
  }, [value]);
  return (
    <div className="field flex items-center gap-1">
      <span className="text-muted" aria-hidden>
        ₹
      </span>
      <input
        id={id}
        autoFocus={autoFocus}
        inputMode="decimal"
        autoComplete="off"
        className="field-bare num"
        placeholder={placeholder ?? "0"}
        value={text}
        onChange={(e) => {
          const raw = e.target.value.replace(/[,\s₹]/g, "");
          if (!raw) {
            setText("");
            emitted.current = null;
            return onChange(null);
          }
          const m = /^(\d{0,11})(?:\.(\d{0,2}))?$/.exec(raw);
          if (!m) return; // ignore a keystroke that isn't a valid amount; the text stays as it was
          setText(e.target.value.replace(/[^\d.,]/g, ""));
          const p = Number(m[1] || "0") * 100 + Number((m[2] ?? "").padEnd(2, "0") || "0");
          emitted.current = p;
          onChange(p);
        }}
      />
    </div>
  );
}

export { formatINR };
