/**
 * One place for every screen's query key + fetch, so a prefetch and the screen that later reads
 * it can never disagree on the key (a mismatched key is a silent cache miss).
 */
import { keepPreviousData, queryOptions, type QueryClient } from "@tanstack/react-query";
import { api, type ExpenseFilters } from "@/lib/api/client";
import { monthOf, todayIST } from "@/lib/money/dates";

/** What the Expenses screen asks for before any filter is touched. */
export function defaultExpenseFilters(month: string, category = ""): ExpenseFilters {
  return { month, category, method: "", status: "", paidBy: "", q: "" };
}

export const Q = {
  me: () => queryOptions({ queryKey: ["me"], queryFn: api.me, staleTime: 60_000 }),
  categories: () => queryOptions({ queryKey: ["categories"], queryFn: api.categories, staleTime: 5 * 60_000 }),
  alerts: () => queryOptions({ queryKey: ["alerts"], queryFn: api.alerts }),
  funds: () => queryOptions({ queryKey: ["funds"], queryFn: api.funds }),
  plan: () => queryOptions({ queryKey: ["plan"], queryFn: api.plan }),
  settings: () => queryOptions({ queryKey: ["settings"], queryFn: api.settings, staleTime: 5 * 60_000 }),
  dashboard: (month: string, who: string) => queryOptions({ queryKey: ["dashboard", month, who], queryFn: () => api.dashboard(month, who), placeholderData: keepPreviousData }),
  expenses: (f: ExpenseFilters) => queryOptions({ queryKey: ["expenses", f], queryFn: () => api.expenses(f), placeholderData: keepPreviousData }),
  budget: (month: string) => queryOptions({ queryKey: ["budget", month], queryFn: () => api.budget(month) }),
  goals: (month: string) => queryOptions({ queryKey: ["goals", month], queryFn: () => api.goals(month), placeholderData: keepPreviousData }),
  household: (month: string) => queryOptions({ queryKey: ["household", month], queryFn: () => api.householdSummary(month), placeholderData: keepPreviousData }),
  insights: (month: string) => queryOptions({ queryKey: ["insights", month], queryFn: () => api.insights(month), placeholderData: keepPreviousData }),
  surplus: (month: string) => queryOptions({ queryKey: ["surplus", month], queryFn: () => api.surplus(month), placeholderData: keepPreviousData }),
};

/**
 * Start loading a screen's data before the screen opens — on hover, focus or touch of its link,
 * and for the current route in parallel with the sign-in check. Cached data is reused, so this
 * is cheap to call often. `month` is the month the screens are showing (UI store).
 */
export function prefetchRoute(qc: QueryClient, href: string, month = monthOf(todayIST()), who = "all") {
  const path = href.split(/[?#]/)[0] ?? "/";
  switch (path) {
    case "/":
      void qc.prefetchQuery(Q.dashboard(month, who));
      void qc.prefetchQuery(Q.categories());
      void qc.prefetchQuery(Q.funds());
      break;
    case "/expenses":
      void qc.prefetchQuery(Q.expenses(defaultExpenseFilters(monthOf(todayIST()))));
      void qc.prefetchQuery(Q.categories());
      break;
    case "/budget":
      void qc.prefetchQuery(Q.budget(month));
      void qc.prefetchQuery(Q.categories());
      break;
    case "/funds":
      void qc.prefetchQuery(Q.funds());
      break;
    case "/plan":
      void qc.prefetchQuery(Q.plan());
      break;
    case "/goals":
      void qc.prefetchQuery(Q.goals(month));
      void qc.prefetchQuery(Q.categories());
      break;
    case "/surplus":
      void qc.prefetchQuery(Q.surplus(month));
      break;
    case "/insights":
      void qc.prefetchQuery(Q.insights(month));
      break;
    case "/household":
      void qc.prefetchQuery(Q.household(month));
      break;
    case "/alerts":
      void qc.prefetchQuery(Q.alerts());
      break;
    case "/settings":
      void qc.prefetchQuery(Q.settings());
      void qc.prefetchQuery(Q.categories());
      break;
  }
}
