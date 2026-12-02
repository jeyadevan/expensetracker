/** Zod schemas shared by client (forms, offline queue) and server (route validation). */
import { z } from "zod";

const paise = z.number().int().safe();
const positivePaise = paise.positive();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
export const monthStr = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "YYYY-MM");
const idStr = z.string().min(1).max(64);

export const paymentMethods = ["cash", "upi", "card", "netbanking", "auto"] as const;

export const expenseInput = z.object({
  id: idStr.optional(), // client-generated for offline-first writes
  categoryId: idStr,
  amountPaise: positivePaise,
  spentOn: isoDate,
  paidByUserId: idStr.nullish(),
  payeeId: idStr.nullish(),
  status: z.enum(["planned", "paid"]).default("paid"),
  isPrivate: z.boolean().default(false),
  split: z.enum(["shared", "personal"]).default("shared"),
  note: z.string().max(500).nullish(),
  paymentMethod: z.enum(paymentMethods).default("upi"),
  tags: z.array(z.string().max(40)).max(20).default([]),
  /** user confirmed adding to a closed (over-cap) category */
  confirmOverCap: z.boolean().optional(),
  /** user confirmed a near-duplicate */
  confirmDuplicate: z.boolean().optional(),
});
export type ExpenseInput = z.input<typeof expenseInput>;
export const expensePatch = expenseInput.partial().omit({ id: true });

export const categoryInput = z.object({
  name: z.string().min(1).max(60),
  icon: z.string().max(8).default("🧾"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#64748b"),
  kind: z.enum(["need", "want", "emi", "saving", "giving", "support"]).default("need"),
  block: z.enum(["commitment", "house", "extra"]).default("house"),
  aliases: z.array(z.string().max(60)).default([]),
  warnPct: z.number().int().min(1).max(200).nullish(),
  criticalPct: z.number().int().min(1).max(300).nullish(),
  isArchived: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});
export const categoryMerge = z.object({ fromId: idStr, intoId: idStr });

export const payeeInput = z.object({
  name: z.string().min(1).max(60),
  kind: z.enum(["person", "institution", "chit", "lender"]).default("person"),
  defaultCategoryId: idStr.nullish(),
  linkedFundId: idStr.nullish(),
  isRecurring: z.boolean().default(false),
  note: z.string().max(300).nullish(),
});

export const budgetPut = z.object({
  month: monthStr,
  allocationMode: z.enum(["savings_first", "spend_first"]),
  allocatedPaise: paise.nonnegative().optional(),
  expectedIncomePaise: paise.nonnegative().nullish(),
  caps: z.array(z.object({ categoryId: idStr, capPaise: paise.nonnegative(), rolloverEnabled: z.boolean().default(false) })),
});

export const incomeInput = z.object({
  userId: idStr.nullish(),
  month: monthStr,
  amountPaise: positivePaise,
  kind: z.enum(["salary", "bonus", "rent", "freelance", "other"]).default("salary"),
  isVariable: z.boolean().default(false),
  receivedOn: isoDate.nullish(),
  note: z.string().max(300).nullish(),
});

export const fundInput = z.object({
  name: z.string().min(1).max(60),
  kind: z.enum(["goal", "sinking", "emergency", "chit", "investment"]),
  targetPaise: paise.nonnegative().nullish(),
  targetDate: isoDate.nullish(),
  monthlyCapPaise: paise.nonnegative().nullish(),
  priority: z.number().int().min(0).max(99).default(5),
  icon: z.string().max(8).default("🎯"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#6366f1"),
  inflationBps: z.number().int().min(0).max(5_000).nullish(),
  cadence: z.enum(["one_off", "annual", "quarterly"]).default("one_off"),
  autoContribute: z.boolean().default(false),
  linkedCategoryId: idStr.nullish(),
  status: z.enum(["active", "paused", "done"]).default("active"),
  note: z.string().max(300).nullish(),
  chitMonthlyPaise: paise.nonnegative().nullish(),
  chitMonthsTotal: z.number().int().min(0).max(600).nullish(),
  chitMonthsPaid: z.number().int().min(0).max(600).nullish(),
  chitExpectedPayoutPaise: paise.nonnegative().nullish(),
  chitPayoutMonth: monthStr.nullish(),
  purchasePricePaise: paise.nonnegative().nullish(),
  downPaymentBps: z.number().int().min(0).max(10_000).nullish(),
  oneTimeCostsPaise: paise.nonnegative().nullish(),
  loanRateBps: z.number().int().min(0).max(5_000).nullish(),
  loanTenureMonths: z.number().int().min(0).max(480).nullish(),
});
export const fundPatch = fundInput.partial();

export const contributionInput = z.object({
  amountPaise: paise.refine((v) => v !== 0, "amount cannot be 0"),
  contributedOn: isoDate,
  source: z.enum(["manual", "auto", "month_close", "surplus", "withdrawal", "chit", "payout"]).default("manual"),
  reason: z.string().max(300).nullish(),
});

export const distributeInput = z.object({ amountPaise: positivePaise, commit: z.boolean().default(false), source: z.enum(["surplus", "month_close", "manual", "payout"]).default("surplus") });

export const goalInput = z.object({
  month: monthStr,
  type: z.enum(["save_amount", "cap_category", "reduce_vs_avg", "no_spend_days", "log_streak"]),
  targetValue: z.number().int().min(0),
  categoryId: idStr.nullish(),
  fundId: idStr.nullish(),
  ownerUserId: idStr.nullish(),
  carryForward: z.boolean().default(true),
});

export const settingsPatch = z.object({
  warnThreshold: z.number().int().min(1).max(200).optional(),
  criticalThreshold: z.number().int().min(1).max(300).optional(),
  dailyReminderAt: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  weeklyReviewDay: z.enum(["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]).optional(),
  defaultInflationBps: z.number().int().min(0).max(5_000).optional(),
  emergencyFundMonths: z.number().int().min(1).max(36).optional(),
  maxEmiToIncomePct: z.number().int().min(1).max(100).optional(),
  riskProfile: z.enum(["conservative", "balanced", "growth"]).optional(),
  loanBalancePaise: paise.nonnegative().nullish(),
  loanRateBps: z.number().int().min(0).max(5_000).nullish(),
  theme: z.enum(["system", "light", "dark"]).optional(),
  weekStart: z.enum(["MON", "SUN"]).optional(),
  householdName: z.string().min(1).max(80).optional(),
});

export const policyInput = z.object({
  kind: z.enum(["term_life", "health", "personal_accident", "critical_illness", "vehicle", "other"]),
  provider: z.string().max(80).nullish(),
  policyNoLast4: z.string().max(4).nullish(),
  coverPaise: paise.nonnegative().nullish(),
  premiumPaise: paise.nonnegative().nullish(),
  cadence: z.enum(["monthly", "quarterly", "annual"]).default("annual"),
  renewalOn: isoDate.nullish(),
  insuredUserId: idStr.nullish(),
  isEmployerProvided: z.boolean().default(false),
  linkedFundId: idStr.nullish(),
  note: z.string().max(300).nullish(),
  status: z.enum(["active", "lapsed", "planned"]).default("active"),
});

export const recurringInput = z.object({
  label: z.string().min(1).max(80),
  amountPaise: positivePaise,
  categoryId: idStr.nullish(),
  fundId: idStr.nullish(),
  payeeId: idStr.nullish(),
  cadence: z.enum(["monthly", "weekly", "yearly"]).default("monthly"),
  dayOfMonth: z.number().int().min(1).max(31).default(1),
  startOn: isoDate.nullish(),
  endOn: isoDate.nullish(),
  autoPost: z.boolean().default(true),
});

export const inviteInput = z.object({ email: z.string().email().nullish(), role: z.enum(["member", "viewer"]).default("member") });
export const pinInput = z.object({ pin: z.string().regex(/^\d{4}$/, "4 digits") });
export const householdCreate = z.object({ name: z.string().min(1).max(80), seed: z.enum(["appendix", "blank"]).default("blank") });
