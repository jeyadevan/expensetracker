/**
 * SPEC §12.0 rule 1 — the ONLY module that talks to /api/*. Components call these
 * functions (through TanStack Query), never fetch() directly. In the Release-2 APK,
 * NEXT_PUBLIC_API_BASE points at the deployed Vercel API and auth switches to a
 * Bearer token here — no component changes.
 */
import type { ExpenseInput } from "@/lib/schemas";
import type * as T from "./types";

const BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
  get code(): string | undefined {
    return typeof this.data.code === "string" ? this.data.code : undefined;
  }
}

export class OfflineError extends Error {}

async function request<R>(method: string, path: string, body?: unknown): Promise<R> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      credentials: "include",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new OfflineError("Network unavailable");
  }
  const ct = res.headers.get("content-type") ?? "";
  const data: unknown = ct.includes("application/json") ? await res.json() : await res.text();
  if (!res.ok) {
    const obj = (typeof data === "object" && data !== null ? data : { error: String(data) }) as Record<string, unknown>;
    throw new ApiError(res.status, typeof obj.error === "string" ? obj.error : `HTTP ${res.status}`, obj);
  }
  return data as R;
}

const qs = (o: Record<string, string | number | null | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== null && v !== undefined && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export type ExpenseFilters = { month?: string; from?: string; to?: string; category?: string; method?: string; paidBy?: string; status?: string; min?: number; max?: number; q?: string; tag?: string };

export const api = {
  // session / household
  authProviders: () => request<{ google: boolean; dev: boolean }>("GET", "/api/auth-providers"),
  me: () => request<T.Me>("GET", "/api/me"),
  createHousehold: (b: { name: string; seed: "appendix" | "blank" }) => request<{ householdId: string }>("POST", "/api/household", b),
  invites: () => request<T.Invite[]>("GET", "/api/household/invites"),
  createInvite: (b: { email?: string | null; role: "member" | "viewer" }) => request<T.Invite>("POST", "/api/household/invites", b),
  revokeInvite: (id: string) => request<{ ok: true }>("DELETE", `/api/household/invites${qs({ id })}`),
  join: (token: string) => request<{ householdId: string }>("POST", "/api/household/join", { token }),
  setMemberRole: (id: string, role: T.Member["role"]) => request<{ ok: true }>("PATCH", `/api/household/members/${id}`, { role }),
  removeMember: (id: string) => request<{ ok: true }>("DELETE", `/api/household/members/${id}`),
  householdSummary: (month: string) => request<T.HouseholdSummary>("GET", `/api/household/summary${qs({ month })}`),
  setPin: (pin: string) => request<{ ok: true }>("PUT", "/api/me/pin", { pin }),
  verifyPin: (pin: string) => request<{ ok: true; noPin?: boolean }>("POST", "/api/me/pin", { pin }),
  clearPin: () => request<{ ok: true }>("DELETE", "/api/me/pin"),

  // ledger
  dashboard: (month: string, who: string) => request<T.Dashboard>("GET", `/api/dashboard${qs({ month, who })}`),
  expenses: (f: ExpenseFilters) => request<T.Expense[]>("GET", `/api/expenses${qs(f)}`),
  createExpense: (b: ExpenseInput) => request<{ expense: T.Expense; alertsFired?: number; replay?: boolean }>("POST", "/api/expenses", b),
  updateExpense: (id: string, b: Partial<ExpenseInput>) => request<T.Expense>("PATCH", `/api/expenses/${id}`, b),
  deleteExpense: (id: string) => request<{ ok: true }>("DELETE", `/api/expenses/${id}`),
  restoreExpense: (id: string) => request<{ ok: true }>("POST", `/api/expenses/${id}`),
  categories: () => request<T.Category[]>("GET", "/api/categories"),
  createCategory: (b: Partial<T.Category> & { name: string }) => request<{ id: string }>("POST", "/api/categories", b),
  updateCategory: (id: string, b: Partial<T.Category>) => request<{ ok: true }>("PATCH", `/api/categories/${id}`, b),
  deleteCategory: (id: string) => request<{ ok: true }>("DELETE", `/api/categories/${id}`),
  mergeCategories: (fromId: string, intoId: string) => request<{ ok: true }>("PUT", "/api/categories", { fromId, intoId }),
  payees: () => request<T.Payee[]>("GET", "/api/payees"),
  createPayee: (b: { name: string; kind: T.Payee["kind"]; defaultCategoryId?: string | null }) => request<{ id: string }>("POST", "/api/payees", b),
  deletePayee: (id: string) => request<{ ok: true }>("DELETE", `/api/payees${qs({ id })}`),

  // month
  budget: (month: string) => request<T.BudgetView>("GET", `/api/budget${qs({ month })}`),
  saveBudget: (b: { month: string; allocationMode: "savings_first" | "spend_first"; allocatedPaise?: number; expectedIncomePaise?: number | null; caps: Array<{ categoryId: string; capPaise: number; rolloverEnabled: boolean }> }) => request<{ ok: true }>("PUT", "/api/budget", b),
  copyBudget: (month: string) => request<{ copied: number }>("POST", "/api/budget", { month }),
  incomes: (month?: string) => request<T.Income[]>("GET", `/api/incomes${qs({ month })}`),
  addIncome: (b: { userId?: string | null; month: string; amountPaise: number; kind: T.Income["kind"]; isVariable?: boolean; note?: string | null }) => request<{ id: string }>("POST", "/api/incomes", b),
  deleteIncome: (id: string) => request<{ ok: true }>("DELETE", `/api/incomes${qs({ id })}`),
  closeMonth: (month: string) => request<{ closed: boolean; surplus?: number | null }>("POST", "/api/month-close", { month }),

  // funds & plan
  funds: () => request<T.FundWithMath[]>("GET", "/api/funds"),
  fund: (id: string) => request<T.FundDetail>("GET", `/api/funds/${id}`),
  createFund: (b: Record<string, unknown>) => request<{ id: string }>("POST", "/api/funds", b),
  updateFund: (id: string, b: Record<string, unknown>) => request<{ ok: true }>("PATCH", `/api/funds/${id}`, b),
  deleteFund: (id: string) => request<{ ok: true }>("DELETE", `/api/funds/${id}`),
  contribute: (id: string, b: { amountPaise: number; contributedOn: string; reason?: string | null; source?: string }) => request<{ id: string; savedPaise: number }>("POST", `/api/funds/${id}/contributions`, b),
  raidPreview: (id: string, amountPaise: number) => request<{ delayMonths: number | null; actualPm: number }>("GET", `/api/funds/${id}/contributions${qs({ withdraw: amountPaise })}`),
  distribute: (amountPaise: number, commit: boolean) => request<T.DistributeResult>("POST", "/api/funds/distribute", { amountPaise, commit }),
  plan: () => request<T.PlanView>("GET", "/api/plan"),
  goals: (month: string) => request<T.GoalsView>("GET", `/api/goals${qs({ month })}`),
  createGoal: (b: { month: string; type: T.MonthGoalRow["type"]; targetValue: number; categoryId?: string | null; carryForward?: boolean }) => request<{ id: string }>("POST", "/api/goals", b),
  updateGoal: (id: string, b: Partial<{ targetValue: number; carryForward: boolean }>) => request<{ ok: true }>("PATCH", `/api/goals${qs({ id })}`, b),
  deleteGoal: (id: string) => request<{ ok: true }>("DELETE", `/api/goals${qs({ id })}`),

  // insight surfaces
  alerts: () => request<T.Alert[]>("GET", "/api/alerts"),
  markAlert: (id: string, action: "read" | "dismiss") => request<{ ok: true }>("PATCH", "/api/alerts", { id, action }),
  compare: (base: string, against: string) => request<T.CompareView>("GET", `/api/compare${qs({ base, against })}`),
  surplus: (month: string) => request<T.SurplusView>("GET", `/api/surplus${qs({ month })}`),
  insights: (month: string) => request<T.InsightsView>("GET", `/api/insights${qs({ month })}`),
  insightState:(cardId: string, state: "dismissed" | "snoozed" | "converted") => request<{ ok: true }>("POST", "/api/insights", { cardId, state }),
  weekReviews: () => request<T.WeekReview[]>("GET", "/api/week-reviews"),
  reviewWeek: (id: string, pushToFundId?: string | null, note?: string | null) => request<{ ok: true; pushed: number }>("PATCH", "/api/week-reviews", { id, pushToFundId, note }),
  generateWeekReview: () => request<{ created: boolean; weekStart: string }>("POST", "/api/week-reviews"),

  // settings & misc
  settings: () => request<T.Settings>("GET", "/api/settings"),
  updateSettings: (b: Record<string, unknown>) => request<T.Settings>("PATCH", "/api/settings", b),
  policies: () => request<T.Policy[]>("GET", "/api/policies"),
  createPolicy: (b: Record<string, unknown>) => request<{ id: string }>("POST", "/api/policies", b),
  updatePolicy: (id: string, b: Record<string, unknown>) => request<{ ok: true }>("PATCH", `/api/policies${qs({ id })}`, b),
  deletePolicy: (id: string) => request<{ ok: true }>("DELETE", `/api/policies${qs({ id })}`),
  recurring: () => request<T.RecurringRule[]>("GET", "/api/recurring"),
  createRecurring: (b: Record<string, unknown>) => request<{ id: string; nextRunOn: string }>("POST", "/api/recurring", b),
  deleteRecurring: (id: string) => request<{ ok: true }>("DELETE", `/api/recurring${qs({ id })}`),
  runRecurring: () => request<{ posted: number }>("PUT", "/api/recurring"),
  sync: (since: string) => request<T.SyncResponse>("GET", `/api/sync${qs({ since })}`),
  pushSubscribe: (sub: PushSubscriptionJSON) => request<{ ok: true }>("POST", "/api/push", sub),
  importBackup: (data: unknown) => request<{ imported: Record<string, number> }>("POST", "/api/import", data),
  exportUrl: (format: "json" | "csv", f: { from?: string; to?: string } = {}) => `${BASE}/api/export${qs({ format, ...f })}`,
};
