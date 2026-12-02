/** Response shapes the UI relies on. Rows mirror drizzle/schema.ts (type-only import — no server code reaches the client). */
import type { Alert, Budget, Category, Expense, Fund, FundContribution, Household, Income, MonthGoalRow, Payee, Policy, RecurringRule, Settings, WeekReview } from "@/drizzle/schema";
import type { MonthAllocation } from "@/lib/money/month";
import type { CapStatus } from "@/lib/money/caps";
import type { HouseholdPosition, PersonShare } from "@/lib/money/household";
import type { FundMath } from "@/lib/money/funds";
import type { Feasibility, MonthPlanResult } from "@/lib/money/plan";
import type { PurchasePlan } from "@/lib/money/emi";
import type { GoalProgress } from "@/lib/money/goals";
import type { Comparison } from "@/lib/money/compare";
import type { ChitPlan, ProjectionInput, ProjectionResult } from "@/lib/money/projection";
import type { Rung, ProtectionFinding, Horizon } from "@/lib/money/ladder";
import type { InsightCard } from "@/lib/money/insights";
import type { WaterfallResult } from "@/lib/money/waterfall";

export type { Alert, Budget, Category, Expense, Fund, FundContribution, Household, Income, MonthGoalRow, Payee, Policy, RecurringRule, Settings, WeekReview };

export interface Member {
  id: string;
  name: string;
  email: string;
  role: "owner" | "member" | "viewer";
  avatarColor: string;
  joinedAt: string | null;
}

export interface Me {
  user: { userId: string; email: string; name: string; householdId: string | null; role: "owner" | "member" | "viewer"; hasPin: boolean };
  household: Household | null;
  members: Member[];
  settings: Settings | null;
  /** first / last month that has any expense — for sensible defaults */
  dataRange?: { first: string | null; last: string | null };
}

export interface Dashboard {
  month: string;
  today: string;
  who: string;
  mode: "savings_first" | "spend_first";
  incomeEntered: boolean;
  allocationSource: "manual" | "caps" | "derived";
  allocation: MonthAllocation;
  position: HouseholdPosition;
  committedSavingsPlanned: number;
  fixedRecurring: number;
  caps: Array<CapStatus & { name: string; icon: string; color: string }>;
  last5: Expense[];
  settled: number;
  pendingSubtotal: number;
  pendingReview: (WeekReview & { topCategoryName: string | null }) | null;
  unreadAlerts: number;
  feasibility: { status: Feasibility["status"]; gap: number; headroom: number } | null;
  goals: Array<GoalProgress & { id: string; type: MonthGoalRow["type"]; categoryId: string | null }>;
  logStreak: number;
}

export interface BudgetView {
  month: string;
  plan: { allocatedPaise: number; expectedIncomePaise: number | null; allocationMode: "savings_first" | "spend_first"; closedAt: string | null } | null;
  mode: "savings_first" | "spend_first";
  expectedIncome: number | null;
  incomeRows: Income[];
  monthPlan: MonthPlanResult;
  allocated: number;
  fixedRecurring: number;
  feasibility: Feasibility | null;
  budgets: Budget[];
  statuses: CapStatus[];
  suggestions: Record<string, number>;
}

export type FundWithMath = Fund & { math: FundMath; contributedThisMonth: number; contributionCount: number; horizon: Horizon | null; billDueSoon: boolean };

export interface FundDetail {
  fund: Fund;
  math: FundMath;
  contributions: FundContribution[];
  series: Array<{ month: string; actual: number; required: number }>;
  purchase: (PurchasePlan & { existingEmi: number; incomeEntered: boolean }) | null;
  tradeoff: Array<{ downPaymentBps: number } & PurchasePlan> | null;
  horizon: Horizon | null;
  chit: { monthsLeft: number; toPay: number; progressBps: number } | null;
  /** Σ monthly-equivalent of recurring rules auto-posting into this fund this month (counted in Budget’s committed savings) */
  recurringPm: number;
  context: { incomePaise: number | null; existingEmiPaise: number; maxEmiToIncomePct: number };
}

export interface PlanView {
  input: ProjectionInput;
  baseline: ProjectionResult;
  /** active chits on their fixed schedule — shown on the chart and timeline, not part of `input` */
  chits: Array<ChitPlan & { id: string; name: string; icon: string; savedPaise: number; monthlyPaise: number | null; payoutPaise: number | null; payoutMonth: string | null }>;
  funds: Array<Pick<Fund, "id" | "name" | "kind" | "color" | "icon" | "status" | "targetDate" | "targetPaise" | "savedPaise"> & { math: FundMath }>;
  feasibility: Feasibility | null;
  monthPlan: MonthPlanResult;
  expectedIncome: number | null;
}

export interface GoalsView {
  month: string;
  goals: Array<MonthGoalRow & { progress: GoalProgress; streak: number }>;
  history: Array<{ id: string; month: string; type: MonthGoalRow["type"]; categoryId: string | null; status: MonthGoalRow["status"]; resultValue: number | null; targetValue: number }>;
}

export type CompareView = Comparison & { sparklines: Record<string, number[]>; sentence: string };

export interface HouseholdSummary {
  month: string;
  position: HouseholdPosition;
  people: Array<Member & Partial<PersonShare> & { income: number; incomeEntered: boolean; paidTotal: number; savingsPaid: number }>;
  incomeRows: Income[];
}

export interface SurplusView {
  month: string;
  position: HouseholdPosition;
  ladder: { rungs: Rung[]; leftoverPaise: number; disclaimer: string };
  protection: ProtectionFinding[];
  insights: InsightCard[];
  avgOutflow: number;
  emergencyTarget: number;
  trailingVariable: number;
  disclaimer: string;
}

export type DistributeResult = WaterfallResult & { summary: string; committed: boolean; avgMonthlyExpense: number };

export interface SyncResponse {
  serverTime: string;
  expenses: Expense[];
  contributions: FundContribution[];
  categories: Category[];
  funds: Fund[];
  othersAdded: Array<{ id: string; amountPaise: number; categoryId: string; byName: string; createdAt: string; isPrivate: boolean }>;
}

export interface InsightsView {
  months: string[];
  trend: Array<{ month: string; expense: number; saved: number; cashOut: number; income: number | null; savingsRateBps: number | null; need: number; want: number; emi: number; giving: number; support: number; saving: number }>;
  categories: Array<{ id: string; name: string; icon: string; value: number }>;
  heat: Array<{ id: string; name: string; icon: string; byMonth: Record<string, number> }>;
  weeks: Array<{ week: string; value: number }>;
  topNotes: Array<{ note: string; value: number }>;
}

export interface Invite {
  id: string;
  email: string | null;
  role: "member" | "viewer";
  token: string;
  expiresAt: string;
  path?: string;
}
