/**
 * Calendar helpers. Dates are ISO strings: day 'YYYY-MM-DD', month 'YYYY-MM'.
 * All arithmetic is on whole days / months — no time-of-day, no floats.
 */

export type ISODate = string; // 2026-12-01
export type Month = string; // 2026-12

const IST_OFFSET_MIN = 330;

export function todayIST(now: Date = new Date()): ISODate {
  return new Date(now.getTime() + IST_OFFSET_MIN * 60_000).toISOString().slice(0, 10);
}

export function monthOf(d: ISODate): Month {
  return d.slice(0, 7);
}

function parts(d: ISODate): [number, number, number] {
  const [y, m, dd] = d.split("-").map(Number);
  return [y ?? 0, m ?? 1, dd ?? 1];
}

export function daysInMonth(month: Month): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y ?? 0, m ?? 1, 0)).getUTCDate();
}

export function addMonths(month: Month, n: number): Month {
  const [y, m] = month.split("-").map(Number);
  const idx = (y ?? 0) * 12 + ((m ?? 1) - 1) + n;
  const ny = Math.floor(idx / 12);
  const nm = idx - ny * 12 + 1;
  return `${String(ny).padStart(4, "0")}-${String(nm).padStart(2, "0")}`;
}

/** Whole calendar months from a to b (b later → positive). Accepts days or months. */
export function monthsBetween(a: ISODate | Month, b: ISODate | Month): number {
  const [ay, am] = a.split("-").map(Number);
  const [by, bm] = b.split("-").map(Number);
  return ((by ?? 0) - (ay ?? 0)) * 12 + ((bm ?? 1) - (am ?? 1));
}

export function addDays(d: ISODate, n: number): ISODate {
  const [y, m, dd] = parts(d);
  return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10);
}

export function daysBetween(a: ISODate, b: ISODate): number {
  const [ay, am, ad] = parts(a);
  const [by, bm, bd] = parts(b);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

export function firstOfMonth(month: Month): ISODate {
  return `${month}-01`;
}

export function lastOfMonth(month: Month): ISODate {
  return `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
}

export function dayOfMonth(d: ISODate): number {
  return parts(d)[2];
}

/** 0 = Monday … 6 = Sunday */
export function weekdayMon0(d: ISODate): number {
  const [y, m, dd] = parts(d);
  return (new Date(Date.UTC(y, m - 1, dd)).getUTCDay() + 6) % 7;
}

export function startOfWeek(d: ISODate, weekStart: "MON" | "SUN" = "MON"): ISODate {
  const wd = weekdayMon0(d);
  const back = weekStart === "MON" ? wd : (wd + 1) % 7;
  return addDays(d, -back);
}

export function monthsRange(from: Month, to: Month): Month[] {
  const out: Month[] = [];
  for (let m = from; monthsBetween(m, to) >= 0; m = addMonths(m, 1)) out.push(m);
  return out;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatMonth(month: Month): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTH_NAMES[(m ?? 1) - 1]} ${y}`;
}

export function formatDay(d: ISODate): string {
  const [, m, dd] = parts(d);
  return `${dd} ${MONTH_NAMES[m - 1]}`;
}
