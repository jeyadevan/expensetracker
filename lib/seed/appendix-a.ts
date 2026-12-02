/**
 * SPEC Appendix A — the paper ledger, transcribed verbatim (rupees here,
 * converted to paise at seed time). Used as the seed AND as test fixtures.
 */
import type { Block } from "@/lib/money/household";

export type CatKind = "need" | "want" | "emi" | "saving" | "giving" | "support";

export interface SeedCategory {
  key: string;
  name: string;
  block: Block;
  kind: CatKind;
  icon: string;
  color: string;
  mergedInto?: string;
  aliases?: string[];
  archived?: boolean;
}

export const CATEGORIES: SeedCategory[] = [
  // commitments
  { key: "rent", name: "Rent", block: "commitment", kind: "need", icon: "🏠", color: "#64748b" },
  { key: "emi", name: "EMIs", block: "commitment", kind: "emi", icon: "🏦", color: "#7c3aed", aliases: ["Loan"] },
  { key: "church", name: "Church", block: "commitment", kind: "giving", icon: "⛪", color: "#0ea5e9" },
  { key: "electricity", name: "Electricity", block: "commitment", kind: "need", icon: "💡", color: "#eab308" },
  { key: "gas", name: "Gas", block: "commitment", kind: "need", icon: "🔥", color: "#f97316" },
  { key: "petrol", name: "Petrol", block: "commitment", kind: "need", icon: "⛽", color: "#ef4444" },
  { key: "support", name: "Family support", block: "commitment", kind: "support", icon: "🤝", color: "#14b8a6", aliases: ["Rajeev"] },
  { key: "mobile", name: "Mobile Recharge", block: "commitment", kind: "need", icon: "📱", color: "#6366f1" },
  // house
  { key: "groceries", name: "Groceries", block: "house", kind: "need", icon: "🛒", color: "#22c55e" },
  { key: "meds", name: "Medicines", block: "house", kind: "need", icon: "💊", color: "#ec4899", aliases: ["Meds"] },
  { key: "diaper", name: "Diaper & wipes", block: "house", kind: "need", icon: "🍼", color: "#a855f7" },
  { key: "milk", name: "Milk", block: "house", kind: "need", icon: "🥛", color: "#94a3b8" },
  { key: "egg", name: "Egg", block: "house", kind: "need", icon: "🥚", color: "#f59e0b" },
  { key: "fruits_snacks", name: "Fruits & snacks", block: "house", kind: "need", icon: "🍎", color: "#84cc16", aliases: ["Fruits", "Snacks"] },
  { key: "fruits", name: "Fruits", block: "house", kind: "need", icon: "🍌", color: "#84cc16", mergedInto: "fruits_snacks", archived: true },
  { key: "snacks", name: "Snacks", block: "house", kind: "want", icon: "🍪", color: "#84cc16", mergedInto: "fruits_snacks", archived: true },
  { key: "veg", name: "Vegetables", block: "house", kind: "need", icon: "🥦", color: "#16a34a", aliases: ["Veg"] },
  { key: "nonveg", name: "Non-veg", block: "house", kind: "need", icon: "🍗", color: "#dc2626" },
  { key: "water", name: "Water", block: "house", kind: "need", icon: "💧", color: "#0284c7" },
  // extra
  { key: "clothes", name: "Clothes", block: "extra", kind: "want", icon: "👗", color: "#db2777", aliases: ["Blouse"] },
  { key: "travel", name: "Travel", block: "extra", kind: "want", icon: "🎫", color: "#2563eb", aliases: ["Ticket"] },
  { key: "gifts", name: "Gifts", block: "extra", kind: "giving", icon: "🎁", color: "#e11d48", aliases: ["Gift"] },
  { key: "eating_out", name: "Eating Out", block: "extra", kind: "want", icon: "🍽️", color: "#f43f5e" },
  { key: "misc", name: "Misc", block: "extra", kind: "want", icon: "🧾", color: "#78716c" },
];

export interface SeedPayee {
  key: string;
  name: string;
  kind: "person" | "institution" | "chit" | "lender";
  category?: string;
  fund?: string;
  recurring?: boolean;
}

export const PAYEES: SeedPayee[] = [
  { key: "jos", name: "Jos Alukkas", kind: "chit", fund: "jos_chit", recurring: true },
  { key: "vm", name: "VM chit", kind: "chit", fund: "vm_chit", recurring: true },
  { key: "landlord", name: "Landlord", kind: "institution", category: "rent", recurring: true },
  { key: "lender", name: "Loan", kind: "lender", category: "emi", recurring: true },
  { key: "church", name: "Church", kind: "institution", category: "church", recurring: true },
  { key: "eb", name: "Electricity board", kind: "institution", category: "electricity", recurring: true },
  { key: "gas", name: "Gas agency", kind: "institution", category: "gas", recurring: true },
  { key: "rajeev", name: "Rajeev", kind: "person", category: "support", recurring: true },
  { key: "vinu", name: "Vinu", kind: "person", category: "gifts" },
  { key: "jadwin", name: "Jadwin", kind: "person", category: "gifts" },
];

/** rupees */
export interface LedgerLine {
  label: string;
  category?: string;
  fund?: string;
  payee?: string;
  amount: number;
  /** A.4 — ✓ ticked = paid; circled = planned */
  paid: boolean;
}

export type LedgerMonth = { month: "2026-02" | "2026-03" | "2026-04"; commitment: LedgerLine[]; house: LedgerLine[]; extra: LedgerLine[] };

const c = (label: string, amount: number, o: Partial<LedgerLine> = {}): LedgerLine => ({ label, amount, paid: true, ...o });

/*
 * A.4: the notebook ticks settled items and subtotals them (Mar ₹8,900, Apr ₹8,400)
 * but the transcription does not record WHICH lines were ticked. The house lines
 * marked paid below are one assignment that reproduces both subtotals exactly;
 * the rest are 'planned'. Commitments and February are all paid.
 */
export const LEDGER: LedgerMonth[] = [
  {
    month: "2026-02",
    commitment: [
      c("Jos Alukkas", 25_000, { fund: "jos_chit", payee: "jos" }),
      c("VM chit", 24_000, { fund: "vm_chit", payee: "vm" }),
      c("Rent", 24_000, { category: "rent", payee: "landlord" }),
      c("Loan", 18_000, { category: "emi", payee: "lender" }),
      c("Church", 3_000, { category: "church", payee: "church" }),
      c("Electricity", 600, { category: "electricity", payee: "eb" }),
      c("Gas", 1_000, { category: "gas", payee: "gas" }),
      c("Petrol", 1_200, { category: "petrol" }),
      c("Rajeev", 20_000, { category: "support", payee: "rajeev" }),
    ],
    house: [
      c("Groceries", 2_100, { category: "groceries" }),
      c("Meds", 800, { category: "meds" }),
      c("Diaper & wipes", 1_500, { category: "diaper" }),
      c("Milk", 750, { category: "milk" }),
      c("Egg", 800, { category: "egg" }),
      c("Fruits", 1_000, { category: "fruits" }),
      c("Snacks", 1_000, { category: "snacks" }),
      c("Veg", 2_000, { category: "veg" }),
      c("Non-veg", 3_000, { category: "nonveg" }),
      c("Water", 700, { category: "water" }),
    ],
    extra: [
      c("Blouse", 3_000, { category: "clothes" }),
      c("Ticket", 5_000, { category: "travel" }),
      c("Gift", 15_000, { category: "gifts", payee: "vinu" }),
      c("Gift", 1_000, { category: "gifts", payee: "jadwin" }),
    ],
  },
  {
    month: "2026-03",
    commitment: [
      c("VM chit", 24_000, { fund: "vm_chit", payee: "vm" }),
      c("Rent", 24_000, { category: "rent", payee: "landlord" }),
      c("Loan", 18_500, { category: "emi", payee: "lender" }),
      c("Church", 3_000, { category: "church", payee: "church" }),
      c("Electricity", 600, { category: "electricity", payee: "eb" }),
      c("Gas", 1_000, { category: "gas", payee: "gas" }),
      c("Petrol", 1_500, { category: "petrol" }),
      c("Rajeev", 20_000, { category: "support", payee: "rajeev" }),
    ],
    house: [
      c("Groceries", 3_200, { category: "groceries", paid: false }),
      c("Meds", 800, { category: "meds", paid: false }),
      c("Diaper & wipes", 1_500, { category: "diaper", paid: false }),
      c("Milk", 800, { category: "milk" }),
      c("Egg", 800, { category: "egg" }),
      c("Fruits & snacks", 2_500, { category: "fruits_snacks" }),
      c("Veg", 1_800, { category: "veg" }),
      c("Non-veg", 3_000, { category: "nonveg" }),
      c("Water", 700, { category: "water", paid: false }),
    ],
    extra: [],
  },
  {
    month: "2026-04",
    commitment: [
      c("VM chit", 24_200, { fund: "vm_chit", payee: "vm" }),
      c("Rent", 24_000, { category: "rent", payee: "landlord" }),
      c("Loan", 18_500, { category: "emi", payee: "lender" }),
      c("Church", 3_000, { category: "church", payee: "church" }),
      c("Electricity", 700, { category: "electricity", payee: "eb" }),
      c("Gas", 1_000, { category: "gas", payee: "gas" }),
      c("Petrol", 1_500, { category: "petrol" }),
      c("Rajeev", 10_000, { category: "support", payee: "rajeev" }),
    ],
    house: [
      c("Groceries", 2_500, { category: "groceries" }),
      c("Meds", 800, { category: "meds" }),
      c("Diaper & wipes", 1_500, { category: "diaper" }),
      c("Milk", 800, { category: "milk" }),
      c("Egg", 800, { category: "egg" }),
      c("Fruits & snacks", 2_500, { category: "fruits_snacks", paid: false }),
      c("Veg", 2_000, { category: "veg" }),
      c("Non-veg", 3_000, { category: "nonveg", paid: false }),
      c("Water", 700, { category: "water", paid: false }),
    ],
    extra: [],
  },
];

/** What the notebook wrote (rupees) — Appendix A, for the reconcile view (§7.4). */
export const WRITTEN_TOTALS: Record<string, { commitment: number; house: number; extra: number }> = {
  "2026-02": { commitment: 116_800, house: 13_650, extra: 24_000 },
  "2026-03": { commitment: 96_600, house: 15_000, extra: 0 },
  "2026-04": { commitment: 82_900, house: 14_600, extra: 0 },
};

export interface SeedFund {
  key: string;
  name: string;
  kind: "goal" | "sinking" | "emergency" | "chit" | "investment";
  priority: number;
  icon: string;
  color: string;
  status: "active" | "paused" | "done";
  cadence?: "one_off" | "annual" | "quarterly";
  /** rupees; null = not yet entered */
  chitMonthly?: number | null;
  monthlyCap?: number | null;
  linkedCategory?: string;
  note?: string;
  chitStartMonth?: string;
}

export const FUNDS: SeedFund[] = [
  { key: "emergency", name: "Emergency Fund", kind: "emergency", priority: 1, icon: "🛟", color: "#0ea5e9", status: "active" },
  { key: "car", name: "Car", kind: "goal", priority: 2, icon: "🚗", color: "#6366f1", status: "active", cadence: "one_off", note: "Price, down payment and date not yet entered" },
  { key: "house", name: "House", kind: "goal", priority: 3, icon: "🏡", color: "#22c55e", status: "active", cadence: "one_off", note: "Target and date not yet entered" },
  { key: "vm_chit", name: "VM Chit", kind: "chit", priority: 0, icon: "🪙", color: "#f59e0b", status: "active", chitMonthly: 24_200, note: "Term and payout not yet entered" },
  { key: "jos_chit", name: "Jos Alukkas chit", kind: "chit", priority: 0, icon: "💍", color: "#d97706", status: "done", chitMonthly: 25_000, note: "Ended after Feb 2026" },
  { key: "chit2", name: "Chit II", kind: "chit", priority: 0, icon: "🪙", color: "#eab308", status: "paused", chitMonthly: null, chitStartMonth: "2027-01", note: "Starts Jan 2027; terms not yet entered" },
  { key: "gifts", name: "Gifts & Occasions", kind: "sinking", priority: 4, icon: "🎁", color: "#e11d48", status: "active", cadence: "annual", monthlyCap: 7_000, linkedCategory: "gifts", note: "Extras 3–4 months a year ≈ ₹84,000/yr" },
  { key: "vehicle_ins", name: "Vehicle Insurance", kind: "sinking", priority: 5, icon: "🛡️", color: "#64748b", status: "active", cadence: "annual", note: "Premium and renewal date not yet entered" },
  { key: "medical", name: "Medical Buffer", kind: "sinking", priority: 6, icon: "🩺", color: "#ec4899", status: "active", cadence: "one_off", linkedCategory: "meds" },
];

/** A.6 — forward recurring commitments after April 2026 (rupees). */
export const FORWARD_RECURRING: Array<{ label: string; amount: number; category?: string; fund?: string; endOn?: string; startOn?: string; day: number }> = [
  { label: "VM chit", amount: 24_200, fund: "vm_chit", day: 5 },
  { label: "Rent", amount: 24_000, category: "rent", day: 1 },
  { label: "Loan EMI", amount: 18_500, category: "emi", day: 5 },
  { label: "Church", amount: 3_000, category: "church", day: 1 },
  { label: "Electricity", amount: 700, category: "electricity", day: 10 },
  { label: "Gas", amount: 1_000, category: "gas", day: 15 },
  { label: "Petrol", amount: 1_500, category: "petrol", day: 1 },
  { label: "Medical (additional)", amount: 1_600, category: "meds", day: 1, startOn: "2026-05-01" },
  { label: "Family support — Rajeev", amount: 10_000, category: "support", day: 1, endOn: "2026-04-30" },
];

/** A.6 published figures (rupees) — the seed must reproduce these. */
export const A6 = { cashOut: 89_100, chit: 24_200, trueExpense: 64_900, extrasPerMonth: 7_000, emergencyTarget6m: 431_400 };
