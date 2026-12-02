/**
 * SPEC §3 data model (SQLite / Turso). Everything is scoped to household_id.
 * Money columns are INTEGER paise. Rates are INTEGER basis points (920 = 9.2%),
 * so no column ever holds a float.
 */
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const id = () => text("id").primaryKey();
const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;
const createdAt = () => text("created_at").notNull().default(now);
const updatedAt = () => text("updated_at").notNull().default(now);
const deletedAt = () => text("deleted_at");
const householdId = () =>
  text("household_id")
    .notNull()
    .references(() => households.id);
const bool = (name: string) => integer(name, { mode: "boolean" });

export const households = sqliteTable("households", {
  id: id(),
  name: text("name").notNull(),
  tz: text("tz").notNull().default("Asia/Kolkata"),
  weekStart: text("week_start", { enum: ["MON", "SUN"] }).notNull().default("MON"),
  currency: text("currency").notNull().default("INR"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const users = sqliteTable(
  "users",
  {
    id: id(),
    householdId: text("household_id").references(() => households.id),
    email: text("email").notNull(),
    name: text("name").notNull(),
    pinHash: text("pin_hash"),
    avatarColor: text("avatar_color").notNull().default("#6366f1"),
    role: text("role", { enum: ["owner", "member", "viewer"] }).notNull().default("member"),
    joinedAt: text("joined_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("users_email").on(t.email)],
);

export const householdInvites = sqliteTable("household_invites", {
  id: id(),
  householdId: householdId(),
  email: text("email"),
  role: text("role", { enum: ["member", "viewer"] }).notNull().default("member"),
  token: text("token").notNull().unique(),
  expiresAt: text("expires_at").notNull(),
  acceptedAt: text("accepted_at"),
  createdAt: createdAt(),
});

export const incomes = sqliteTable(
  "incomes",
  {
    id: id(),
    householdId: householdId(),
    userId: text("user_id").references(() => users.id),
    month: text("month").notNull(),
    amountPaise: integer("amount_paise").notNull(),
    kind: text("kind", { enum: ["salary", "bonus", "rent", "freelance", "other"] }).notNull().default("salary"),
    isVariable: bool("is_variable").notNull().default(false),
    receivedOn: text("received_on"),
    note: text("note"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("incomes_hh_month").on(t.householdId, t.month)],
);

export const categories = sqliteTable(
  "categories",
  {
    id: id(),
    householdId: householdId(),
    name: text("name").notNull(),
    icon: text("icon").notNull().default("🧾"),
    color: text("color").notNull().default("#64748b"),
    kind: text("kind", { enum: ["need", "want", "emi", "saving", "giving", "support"] }).notNull().default("need"),
    block: text("block", { enum: ["commitment", "house", "extra"] }).notNull().default("house"),
    mergedIntoId: text("merged_into_id"),
    aliases: text("aliases", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    warnPct: integer("warn_pct"),
    criticalPct: integer("critical_pct"),
    isArchived: bool("is_archived").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("categories_hh").on(t.householdId)],
);

export const funds = sqliteTable(
  "funds",
  {
    id: id(),
    householdId: householdId(),
    name: text("name").notNull(),
    kind: text("kind", { enum: ["goal", "sinking", "emergency", "chit", "investment"] }).notNull(),
    chitMonthlyPaise: integer("chit_monthly_paise"),
    chitMonthsTotal: integer("chit_months_total"),
    chitMonthsPaid: integer("chit_months_paid"),
    chitExpectedPayoutPaise: integer("chit_expected_payout_paise"),
    chitPayoutMonth: text("chit_payout_month"),
    chitStartMonth: text("chit_start_month"),
    targetPaise: integer("target_paise"),
    targetDate: text("target_date"),
    /** denormalised Σ fund_contributions, maintained on every write */
    savedPaise: integer("saved_paise").notNull().default(0),
    monthlyCapPaise: integer("monthly_cap_paise"),
    priority: integer("priority").notNull().default(5),
    icon: text("icon").notNull().default("🎯"),
    color: text("color").notNull().default("#6366f1"),
    inflationBps: integer("inflation_bps"),
    cadence: text("cadence", { enum: ["one_off", "annual", "quarterly"] }).notNull().default("one_off"),
    autoContribute: bool("auto_contribute").notNull().default(false),
    linkedCategoryId: text("linked_category_id").references(() => categories.id),
    status: text("status", { enum: ["active", "paused", "done"] }).notNull().default("active"),
    note: text("note"),
    // big-purchase planning (kind = goal)
    purchasePricePaise: integer("purchase_price_paise"),
    downPaymentBps: integer("down_payment_bps"),
    oneTimeCostsPaise: integer("one_time_costs_paise"),
    loanRateBps: integer("loan_rate_bps"),
    loanTenureMonths: integer("loan_tenure_months"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("funds_hh").on(t.householdId)],
);

export const payees = sqliteTable(
  "payees",
  {
    id: id(),
    householdId: householdId(),
    name: text("name").notNull(),
    kind: text("kind", { enum: ["person", "institution", "chit", "lender"] }).notNull().default("person"),
    defaultCategoryId: text("default_category_id").references(() => categories.id),
    linkedFundId: text("linked_fund_id").references(() => funds.id),
    isRecurring: bool("is_recurring").notNull().default(false),
    note: text("note"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("payees_hh").on(t.householdId)],
);

export const budgets = sqliteTable(
  "budgets",
  {
    id: id(),
    householdId: householdId(),
    userId: text("user_id").references(() => users.id),
    month: text("month").notNull(),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id),
    capPaise: integer("cap_paise").notNull(),
    rolloverEnabled: bool("rollover_enabled").notNull().default(false),
    carriedInPaise: integer("carried_in_paise").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [uniqueIndex("budgets_hh_month_cat").on(t.householdId, t.month, t.categoryId)],
);

export const monthPlans = sqliteTable(
  "month_plans",
  {
    id: id(),
    householdId: householdId(),
    userId: text("user_id").references(() => users.id),
    month: text("month").notNull(),
    allocatedPaise: integer("allocated_paise").notNull().default(0),
    expectedIncomePaise: integer("expected_income_paise"),
    allocationMode: text("allocation_mode", { enum: ["savings_first", "spend_first"] }).notNull().default("savings_first"),
    committedSavingsPaise: integer("committed_savings_paise").notNull().default(0),
    headroomPaise: integer("headroom_paise").notNull().default(0),
    closedAt: text("closed_at"),
    report: text("report", { mode: "json" }).$type<Record<string, unknown>>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("month_plans_hh_month").on(t.householdId, t.month)],
);

export const recurringRules = sqliteTable(
  "recurring_rules",
  {
    id: id(),
    householdId: householdId(),
    userId: text("user_id").references(() => users.id),
    categoryId: text("category_id").references(() => categories.id),
    /** chit / fund rules post a fund_contribution instead of an expense */
    fundId: text("fund_id").references(() => funds.id),
    payeeId: text("payee_id").references(() => payees.id),
    amountPaise: integer("amount_paise").notNull(),
    cadence: text("cadence", { enum: ["monthly", "weekly", "yearly"] }).notNull().default("monthly"),
    dayOfMonth: integer("day_of_month").notNull().default(1),
    startOn: text("start_on"),
    nextRunOn: text("next_run_on").notNull(),
    endOn: text("end_on"),
    autoPost: bool("auto_post").notNull().default(true),
    label: text("label").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("recurring_hh_next").on(t.householdId, t.nextRunOn)],
);

export const expenses = sqliteTable(
  "expenses",
  {
    id: id(),
    householdId: householdId(),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id),
    amountPaise: integer("amount_paise").notNull(),
    spentOn: text("spent_on").notNull(),
    paidByUserId: text("paid_by_user_id").references(() => users.id),
    payeeId: text("payee_id").references(() => payees.id),
    status: text("status", { enum: ["planned", "paid"] }).notNull().default("paid"),
    isPrivate: bool("is_private").notNull().default(false),
    split: text("split", { enum: ["shared", "personal"] }).notNull().default("shared"),
    note: text("note"),
    paymentMethod: text("payment_method", { enum: ["cash", "upi", "card", "netbanking", "auto"] }).notNull().default("upi"),
    tags: text("tags", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    isRecurringInstance: bool("is_recurring_instance").notNull().default(false),
    recurringId: text("recurring_id").references(() => recurringRules.id),
    createdByUserId: text("created_by_user_id").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    index("expenses_hh_spent").on(t.householdId, t.spentOn),
    index("expenses_hh_cat_spent").on(t.householdId, t.categoryId, t.spentOn),
    index("expenses_hh_paidby_spent").on(t.householdId, t.paidByUserId, t.spentOn),
    index("expenses_hh_updated").on(t.householdId, t.updatedAt),
  ],
);

export const fundContributions = sqliteTable(
  "fund_contributions",
  {
    id: id(),
    householdId: householdId(),
    fundId: text("fund_id")
      .notNull()
      .references(() => funds.id),
    amountPaise: integer("amount_paise").notNull(),
    contributedOn: text("contributed_on").notNull(),
    source: text("source", { enum: ["manual", "auto", "month_close", "surplus", "withdrawal", "chit", "payout"] }).notNull().default("manual"),
    paidByUserId: text("paid_by_user_id").references(() => users.id),
    reason: text("reason"),
    recurringId: text("recurring_id").references(() => recurringRules.id),
    createdByUserId: text("created_by_user_id").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("fund_contrib_fund_on").on(t.fundId, t.contributedOn), index("fund_contrib_hh_on").on(t.householdId, t.contributedOn)],
);

export const monthGoals = sqliteTable(
  "month_goals",
  {
    id: id(),
    householdId: householdId(),
    month: text("month").notNull(),
    type: text("type", { enum: ["save_amount", "cap_category", "reduce_vs_avg", "no_spend_days", "log_streak"] }).notNull(),
    targetValue: integer("target_value").notNull(),
    categoryId: text("category_id").references(() => categories.id),
    fundId: text("fund_id").references(() => funds.id),
    ownerUserId: text("owner_user_id").references(() => users.id),
    resultValue: integer("result_value"),
    status: text("status", { enum: ["active", "met", "missed"] }).notNull().default("active"),
    carryForward: bool("carry_forward").notNull().default(true),
    evaluatedAt: text("evaluated_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("month_goals_hh_month").on(t.householdId, t.month)],
);

export const alerts = sqliteTable(
  "alerts",
  {
    id: id(),
    householdId: householdId(),
    forUserId: text("for_user_id").references(() => users.id),
    type: text("type").notNull(),
    severity: text("severity", { enum: ["info", "warn", "critical"] }).notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    payload: text("payload", { mode: "json" }).$type<Record<string, unknown>>(),
    categoryId: text("category_id").references(() => categories.id),
    goalId: text("goal_id"),
    createdAt: createdAt(),
    readAt: text("read_at"),
    dismissedAt: text("dismissed_at"),
    dedupeKey: text("dedupe_key").notNull(),
  },
  (t) => [uniqueIndex("alerts_hh_dedupe").on(t.householdId, t.dedupeKey), index("alerts_hh_created").on(t.householdId, t.createdAt)],
);

export const weekReviews = sqliteTable(
  "week_reviews",
  {
    id: id(),
    householdId: householdId(),
    weekStart: text("week_start").notNull(),
    weekEnd: text("week_end").notNull(),
    plannedPaise: integer("planned_paise").notNull(),
    spentPaise: integer("spent_paise").notNull(),
    variancePaise: integer("variance_paise").notNull(),
    topCategoryId: text("top_category_id").references(() => categories.id),
    details: text("details", { mode: "json" }).$type<Record<string, unknown>>(),
    status: text("status", { enum: ["pending", "done"] }).notNull().default("pending"),
    note: text("note"),
    generatedAt: text("generated_at").notNull().default(now),
    reviewedAt: text("reviewed_at"),
  },
  (t) => [uniqueIndex("week_reviews_hh_start").on(t.householdId, t.weekStart)],
);

export const settings = sqliteTable("settings", {
  householdId: text("household_id")
    .primaryKey()
    .references(() => households.id),
  warnThreshold: integer("warn_threshold").notNull().default(80),
  criticalThreshold: integer("critical_threshold").notNull().default(100),
  dailyReminderAt: text("daily_reminder_at").notNull().default("21:00"),
  weeklyReviewDay: text("weekly_review_day").notNull().default("SUN"),
  defaultInflationBps: integer("default_inflation_bps").notNull().default(600),
  emergencyFundMonths: integer("emergency_fund_months").notNull().default(6),
  maxEmiToIncomePct: integer("max_emi_to_income_pct").notNull().default(40),
  riskProfile: text("risk_profile", { enum: ["conservative", "balanced", "growth"] }).notNull().default("balanced"),
  /** loan facts for the §8.1 debt rung — nullable = not yet entered */
  loanBalancePaise: integer("loan_balance_paise"),
  loanRateBps: integer("loan_rate_bps"),
  theme: text("theme", { enum: ["system", "light", "dark"] }).notNull().default("system"),
  updatedAt: updatedAt(),
});

export const pushSubscriptions = sqliteTable("push_subscriptions", {
  id: id(),
  householdId: householdId(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  endpoint: text("endpoint").notNull().unique(),
  subscription: text("subscription", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  createdAt: createdAt(),
});

export const policies = sqliteTable("policies", {
  id: id(),
  householdId: householdId(),
  kind: text("kind", { enum: ["term_life", "health", "personal_accident", "critical_illness", "vehicle", "other"] }).notNull(),
  provider: text("provider"),
  policyNoLast4: text("policy_no_last4"),
  coverPaise: integer("cover_paise"),
  premiumPaise: integer("premium_paise"),
  cadence: text("cadence", { enum: ["monthly", "quarterly", "annual"] }).notNull().default("annual"),
  renewalOn: text("renewal_on"),
  insuredUserId: text("insured_user_id").references(() => users.id),
  isEmployerProvided: bool("is_employer_provided").notNull().default(false),
  linkedFundId: text("linked_fund_id").references(() => funds.id),
  note: text("note"),
  status: text("status", { enum: ["active", "lapsed", "planned"] }).notNull().default("active"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
});

export const monthComparisons = sqliteTable(
  "month_comparisons",
  {
    id: id(),
    householdId: householdId(),
    baseMonth: text("base_month").notNull(),
    compareMonth: text("compare_month").notNull(),
    payload: text("payload", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    computedAt: text("computed_at").notNull().default(now),
  },
  (t) => [uniqueIndex("month_cmp_key").on(t.householdId, t.baseMonth, t.compareMonth)],
);

/** Dismissed / snoozed insight cards (§8.2: a dismissed card never reappears that month). */
export const insightStates = sqliteTable(
  "insight_states",
  {
    id: id(),
    householdId: householdId(),
    cardId: text("card_id").notNull(),
    state: text("state", { enum: ["dismissed", "snoozed", "converted"] }).notNull(),
    until: text("until"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("insight_states_key").on(t.householdId, t.cardId)],
);

export type Expense = typeof expenses.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Fund = typeof funds.$inferSelect;
export type FundContribution = typeof fundContributions.$inferSelect;
export type User = typeof users.$inferSelect;
export type Household = typeof households.$inferSelect;
export type Budget = typeof budgets.$inferSelect;
export type MonthPlanRow = typeof monthPlans.$inferSelect;
export type Alert = typeof alerts.$inferSelect;
export type Policy = typeof policies.$inferSelect;
export type Settings = typeof settings.$inferSelect;
export type RecurringRule = typeof recurringRules.$inferSelect;
export type MonthGoalRow = typeof monthGoals.$inferSelect;
export type WeekReview = typeof weekReviews.$inferSelect;
export type Payee = typeof payees.$inferSelect;
export type Income = typeof incomes.$inferSelect;
