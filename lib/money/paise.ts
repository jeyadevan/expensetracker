/**
 * Integer-paise primitives. Every money value in the app is an integer number
 * of paise. Nothing here produces a fractional value.
 */

export type Paise = number;

export function assertPaise(n: number, label = "amount"): asserts n is Paise {
  if (!Number.isSafeInteger(n)) throw new Error(`${label} must be an integer number of paise, got ${n}`);
}

/** Exact floor division for integers (works for negatives). */
export function divFloor(a: number, b: number): number {
  if (b === 0) throw new Error("division by zero");
  const r = a % b;
  const q = (a - r) / b;
  return r !== 0 && (r < 0) !== (b < 0) ? q - 1 : q;
}

/** Exact ceil division for integers. */
export function divCeil(a: number, b: number): number {
  return -divFloor(-a, b);
}

/** Integer division rounded half away from zero. */
export function divRound(a: number, b: number): number {
  if (b < 0) return divRound(-a, -b);
  const sign = a < 0 ? -1 : 1;
  const abs = Math.abs(a);
  return sign * divFloor(2 * abs + b, 2 * b);
}

/** a × num / den, rounded half away from zero, without intermediate overflow. */
export function mulDiv(a: number, num: number, den: number): number {
  const p = BigInt(a) * BigInt(num);
  const d = BigInt(den);
  const neg = (p < 0n) !== (d < 0n);
  const ap = p < 0n ? -p : p;
  const ad = d < 0n ? -d : d;
  const q = (2n * ap + ad) / (2n * ad);
  return Number(neg ? -q : q);
}

export function sum(values: readonly number[]): number {
  let s = 0;
  for (const v of values) s += v;
  return s;
}

export const rupees = (r: number): Paise => r * 100;

/** Parse user input like "1,16,800", "2100.5", "₹ 99.99" into paise. No float maths. */
export function parsePaise(input: string): Paise | null {
  const cleaned = input.replace(/[₹,\s]/g, "");
  const m = /^(-?)(\d+)(?:\.(\d{0,2}))?$/.exec(cleaned);
  if (!m) return null;
  const sign = m[1] === "-" ? -1 : 1;
  const whole = Number(m[2]);
  const frac = Number((m[3] ?? "").padEnd(2, "0"));
  const v = sign * (whole * 100 + frac);
  return Number.isSafeInteger(v) ? v : null;
}

/** Parse a percentage like "9.2" or "6" into integer basis points (920, 600). No float maths. */
export function parseBps(input: string): number | null {
  const m = /^(\d{1,3})(?:\.(\d{0,2}))?$/.exec(input.trim());
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

/** 920 → "9.2", 600 → "6" (for editing percentages). */
export function bpsToInput(b: number | null | undefined): string {
  if (b === null || b === undefined) return "";
  const whole = divFloor(b, 100);
  const frac = b % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, "0").replace(/0$/, "")}`;
}

const groupIN =new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** ₹1,16,800 · ₹2,100.50 · −₹4,000 */
export function formatINR(p: Paise, opts: { sign?: boolean; paise?: "auto" | "always" | "never" } = {}): string {
  const neg = p < 0;
  const abs = Math.abs(p);
  const r = divFloor(abs, 100);
  const f = abs % 100;
  const mode = opts.paise ?? "auto";
  const fracStr = mode === "always" || (mode === "auto" && f !== 0) ? `.${String(f).padStart(2, "0")}` : "";
  const body = `₹${groupIN.format(r)}${fracStr}`;
  if (neg) return `−${body}`;
  return opts.sign && p > 0 ? `+${body}` : body;
}

/** Compact form for chart axes: ₹1.2L, ₹24k */
export function formatINRCompact(p: Paise): string {
  const r = divRound(p, 100);
  const abs = Math.abs(r);
  const sign = r < 0 ? "−" : "";
  if (abs >= 100_00_000) return `${sign}₹${(divRound(abs, 10_00_000) / 10).toString()}Cr`;
  if (abs >= 1_00_000) return `${sign}₹${(divRound(abs, 10_000) / 10).toString()}L`;
  if (abs >= 1_000) return `${sign}₹${divRound(abs, 1_000)}k`;
  return `${sign}₹${abs}`;
}

/** Basis points (1% = 100 bps) of part over whole, rounded. Null when whole is 0. */
export function bps(part: number, whole: number): number | null {
  if (whole === 0) return null;
  return mulDiv(part, 10_000, whole);
}

/** Whole percent (rounded) — display only. */
export function pct(part: number, whole: number): number | null {
  if (whole === 0) return null;
  return mulDiv(part, 100, whole);
}

export function formatBps(b: number | null, digits: 0 | 1 = 0): string {
  if (b === null) return "—";
  if (digits === 0) return `${divRound(b, 100)}%`;
  const tenths = divRound(b, 10);
  const sign = tenths < 0 ? "−" : "";
  const a = Math.abs(tenths);
  return `${sign}${divFloor(a, 10)}.${a % 10}%`;
}
