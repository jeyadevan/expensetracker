# Paisa — Expense Checker PWA

Build spec + Claude Code execution plan.
Owner: Jeyadevan · Currency: INR (₹) · Users: household (2 adults) · ₹0 running cost.

**Release 1 = web app (responsive + installable PWA). Release 2 = Android app.** One codebase; the mobile shell is deferred, not designed out — see §12.0 and §13.

Modelled on three months of the existing paper ledger (Feb–Apr 2026) — see **Appendix A**, which is also the seed/test fixture.

---

## 1. Goal of the app

A personal money-control app that answers four questions at a glance:

1. How much have I spent today / this week / this month?
2. Which expense type is about to blow its cap?
3. Am I on track for the month's allocated amount?
4. When will I reach my savings goals (car, house) at the current rate?
5. Am I hitting **this month's** goal, and is the **multi-year** plan still feasible on this income?
6. How does this month compare with last month — and *which* lines moved?
7. Across both salaries, what is actually left after everything, and what should be done with it?

Non-goals: multi-user accounts, bank/UPI auto-import, tax reports, investment tracking.

---

## 2. Stack (hard constraints)

| Concern | Choice | Why |
|---|---|---|
| Framework | Next.js 15 (App Router) + TypeScript | One repo for UI + API routes |
| UI | Tailwind CSS v4 + shadcn/ui + Recharts | Fast, themeable, no license cost |
| DB | **Turso** (libSQL / SQLite) free tier | Not Supabase; 9GB + 1B row reads free |
| ORM | Drizzle ORM + drizzle-kit migrations | SQLite-native, typed |
| Local store | Dexie (IndexedDB) | Offline-first write queue |
| Auth | Auth.js v5, Google provider + PIN lock | Free, single user |
| Hosting | Vercel Hobby (or Cloudflare Pages) | Free, cron included |
| Scheduled jobs | Vercel Cron → `/api/cron/*` | Weekly check, monthly rollover |
| Notifications | Web Push (VAPID) + in-app alert centre | Free, no vendor |
| Validation | Zod (shared client/server schemas) | Single source of truth |
| State | TanStack Query + Zustand (UI state only) | Cache + optimistic writes |
| Household sync | Cursor sync endpoint + TanStack Query refetch-on-focus | Two phones, no realtime service to pay for |
| Mobile shell | **Capacitor 6** wrapping the same web build | Real installable APK, one codebase |
| Native bits | `@capacitor/local-notifications`, `preferences`, `biometric`, `share` | Reminders without a push server |
| Testing | Vitest (unit) + Playwright (one happy-path e2e) | Enough to trust the money math |

Rules: no paid service, no Supabase, no Firebase. Money is stored as **integer paise** (`amount_paise`) — never floats.

---

## 3. Data model

```ts
// drizzle/schema.ts  (SQLite)

households       // everything below is scoped to a household, not a user
  id, name ('Jeyadevan family'), tz ('Asia/Kolkata'), week_start ('MON'),
  currency ('INR'), created_at

users
  id, household_id, email, name, pin_hash, avatar_color,
  role ('owner'|'member'|'viewer'), joined_at, created_at

household_invites
  id, household_id, email, token, expires_at, accepted_at

incomes           // each earner, each month
  id, household_id, user_id, month ('2026-12'), amount_paise,
  kind ('salary'|'bonus'|'rent'|'freelance'|'other'),
  is_variable (bool), received_on, note

categories       // "expense types"
  id, household_id, name, icon, color,
  kind ('need'|'want'|'emi'|'saving'|'giving'|'support'),
  block ('commitment'|'house'|'extra'),   -- mirrors the paper ledger, see Appendix A
  merged_into_id,                 -- category drift: 'fruits' + 'snacks' → 'fruits & snacks'
  aliases (json),                 -- old names still match on comparison
  is_archived, sort_order, created_at

payees           // "Rajeev", "Vinu", "Church", "VM chit"
  id, household_id, name, kind ('person'|'institution'|'chit'|'lender'),
  default_category_id, linked_fund_id?, is_recurring, note

budgets          // one row per category per month = the cap for that type
  id, user_id, month ('2026-12'), category_id, cap_paise,
  rollover_enabled (bool), carried_in_paise

month_plans      // "current month allocated amount"
  id, user_id, month, allocated_paise, expected_income_paise,
  allocation_mode ('savings_first'|'spend_first'),
  committed_savings_paise,      // derived: Σ required_pm of active funds
  headroom_paise,               // derived: income − savings − recurring − caps
  closed_at

expenses
  id, household_id, category_id, amount_paise, spent_on (date),
  paid_by_user_id,                -- who actually paid
  payee_id?,                      -- who received it
  status ('planned'|'paid'),      -- the ✓ / circled marks in the paper ledger
  is_private (bool),              -- hidden from the other member (gifts), still in totals
  split ('shared'|'personal'),    -- shared = counts against household caps
  note, payment_method ('cash'|'upi'|'card'|'netbanking'|'auto'),
  tags (json), is_recurring_instance, recurring_id,
  created_at, updated_at, created_by_user_id, deleted_at (soft delete)

recurring_rules  // EMIs, rent, mobile recharge, subscriptions
  id, user_id, category_id, amount_paise, cadence ('monthly'|'weekly'|'yearly'),
  day_of_month, next_run_on, end_on, auto_post (bool), label

funds            // long-term goals AND sinking funds — one table, several kinds
  id, household_id, name ('Car'),
  kind ('goal'|'sinking'|'emergency'|'chit'|'investment'),
  -- chit: a monthly outflow that is SAVING, not expense (VM chit, Jos Alukkas)
  chit_monthly_paise, chit_months_total, chit_months_paid,
  chit_expected_payout_paise, chit_payout_month,
  target_paise, target_date, saved_paise,
  monthly_cap_paise,            // max this fund may absorb per month
  priority (int, 1 = fund first), icon, color,
  inflation_pct,                // applied to long horizons
  cadence ('one_off'|'annual'|'quarterly'),   // sinking funds repeat
  auto_contribute (bool), linked_category_id?,  // sinking fund pays out here
  status ('active'|'paused'|'done'), created_at
  -- big-purchase planning (kind='goal'), all nullable:
  purchase_price_paise, down_payment_pct, one_time_costs_paise,
  loan_rate_pct, loan_tenure_months

fund_contributions
  id, fund_id, amount_paise,    // negative = withdrawal / raid
  contributed_on, source ('manual'|'auto'|'month_close'|'surplus'|'withdrawal'),
  reason, created_at

month_goals      // the goal for each month
  id, household_id, month, type, target_value, category_id?, fund_id?,
  owner_user_id?,               -- whose goal: his, hers, or the household's
  result_value, status ('active'|'met'|'missed'), carry_forward (bool),
  evaluated_at, created_at

alerts
  id, household_id, for_user_id?, type, severity ('info'|'warn'|'critical'),
  title, body, payload (json), category_id?, goal_id?,
  created_at, read_at, dismissed_at, dedupe_key (unique per period)

week_reviews     // the weekly check
  id, household_id, week_start, week_end, planned_paise, spent_paise,
  variance_paise, top_category_id, status ('pending'|'done'),
  note, generated_at, reviewed_at

settings
  household_id, warn_threshold (default 80), critical_threshold (default 100),
  daily_reminder_at ('21:00'), weekly_review_day ('SUN'),
  default_inflation_pct (6), emergency_fund_months (6),
  max_emi_to_income_pct (40), risk_profile ('conservative'|'balanced'|'growth'),
  push_subscription (json), theme

policies         // insurance — the biggest uncovered risk is invisible in a spend ledger
  id, household_id, kind ('term_life'|'health'|'personal_accident'|'critical_illness'|'vehicle'|'other'),
  provider, policy_no_last4, cover_paise, premium_paise,
  cadence ('monthly'|'quarterly'|'annual'), renewal_on,
  insured_user_id?, is_employer_provided (bool),
  linked_fund_id?,              -- premium accrues in a sinking fund
  note, status ('active'|'lapsed'|'planned')

month_comparisons // cached, so the compare screen is instant
  id, household_id, base_month, compare_month, payload (json), computed_at
```

Seed categories (editable): Groceries, Vegetables, Water, Medicines, Petrol, Mobile Recharge, EMIs, Eating Out, Travel, Misc.

Seed funds: Emergency Fund (`emergency`), Car (`goal`), House (`goal`), VM Chit (`chit`), Chit II (`chit`, starts Jan 2027), Gifts & Occasions (`sinking`, ₹7,000/mo), Vehicle Insurance (`sinking`, annual), Medical Buffer (`sinking`).

Seed policies: one `health` row with `is_employer_provided = true`. No `term_life` row — its absence is itself the finding the protection-gap rule must surface.

Indexes that matter: `expenses(household_id, spent_on)`, `expenses(household_id, category_id, spent_on)`, `expenses(household_id, paid_by_user_id, spent_on)`, `fund_contributions(fund_id, contributed_on)`.

---

## 4. Core logic (the part that must be exactly right)

All calculations live in `lib/money/*.ts` as pure functions, unit-tested. UI never does arithmetic inline.

### 4.1 Month allocation
```
allocated          = month_plans.allocated_paise
spent_mtd          = Σ expenses in month (deleted_at IS NULL)
remaining          = allocated − spent_mtd
days_left          = days remaining in month (inclusive of today)
safe_to_spend_day  = max(0, remaining / days_left)
burn_rate          = spent_mtd / days_elapsed
projected_eom      = burn_rate × days_in_month
pace_status         = projected_eom <= allocated ? 'on_track'
                   : projected_eom <= allocated × 1.1 ? 'at_risk' : 'over'
```

### 4.2 Category cap (feature 6)
For each category with a budget row in the current month:
```
effective_cap = cap_paise + (rollover_enabled ? carried_in_paise : 0)
used_pct      = spent_in_category / effective_cap × 100

used_pct >= 80  → alert 'CATEGORY_NEAR_CAP'    severity warn
used_pct >= 100 → alert 'CATEGORY_CAP_REACHED'  severity critical + category marked "closed"
```
"Closed" means: the category still accepts entries, but the add-expense sheet shows a red banner, requires a confirm tap, and the entry is tagged `over_cap` for the month report. No silent blocking.

Thresholds come from `settings` (80 / 100 defaults, user-editable per category override).

Alerts are evaluated **after every expense write** (client, optimistic) and again in the nightly/weekly cron (server, authoritative). `dedupe_key = type + category_id + month + threshold` so an alert fires once per threshold per month, not on every entry.

### 4.3 Weekly check (feature 5)
Cron runs each `weekly_review_day` 08:00 IST and creates a `week_reviews` row with status `pending`:
```
planned_week  = allocated × (7 / days_in_month)
spent_week    = Σ expenses in [week_start, week_end]
variance      = planned_week − spent_week
top_category  = category with max spend that week
streak        = consecutive weeks with variance >= 0
```
The app shows a blocking-but-dismissable **Weekly Check card** on the dashboard until the user taps "Reviewed". The card lists: spend vs plan, worst category, biggest single expense, categories crossed caps, and one suggested corrective cap change for the coming week. Marking it reviewed sets `reviewed_at` and can push the surplus into a goal in one tap.

### 4.4 Goals (feature 1)
Short version: each fund has `required_pm`, `actual_pm`, a dated ETA and a health flag. Full long-term model, the funding waterfall, big-purchase/EMI modelling and monthly goals are in **section 5** — they are the heart of the app, not a side feature.

### 4.5 Month close
Last day of month cron: freeze the month, generate the month report, compute per-category rollover into next month's `carried_in_paise`, create next month's `month_plans` (copy of last, editable) and `budgets` rows, offer surplus → goals.

---

## 5. Long-term plan & monthly goals

### 5.1 Three horizons, two mechanisms

Most budget apps only model "spend this month", which is why savings never happen. This app treats three horizons explicitly:

| Horizon | What it is | Examples | Modelled as |
|---|---|---|---|
| Long-term goal | A large purchase years out | Car, house down payment, child's education | `funds.kind = 'goal'` |
| Sinking fund | A known future bill you accrue for monthly instead of being hit once | Vehicle insurance, school fees, festival spend, annual subscriptions, phone replacement, car service | `funds.kind = 'sinking'` (repeats via `cadence`) |
| Monthly goal | One measurable target for this month only | "Save ₹25,000", "Eating Out under ₹2,000", "10 no-spend days" | `month_goals` |

Goals and sinking funds share one table because the math is identical — only the payout differs. A goal pays out once into a purchase; a sinking fund pays out into `linked_category_id` when the bill arrives, then resets for the next cycle.

### 5.2 Savings-first allocation (the important inversion)

Right now `allocated_paise` is typed in and savings is whatever survives. Flip it, because the residual is always ₹0:

```
expected_income
 − committed_savings   = Σ required_pm of active funds (capped by monthly_cap_paise)
 − fixed_recurring     = Σ recurring_rules due this month (EMIs, rent, recharge)
 = allocatable         → distributed across discretionary category caps
```

`month_plans.allocation_mode`:
- `savings_first` (default) — savings is a committed line item; `allocated_paise` is **derived** and the UI shows what's left to spend.
- `spend_first` — the old behaviour, kept so a month can be managed manually.

Savings is a committed outflow in the same way an EMI is. Treating it as one is the single behavioural change that makes a car or house actually arrive.

### 5.3 Feasibility check — the plan has to survive contact with the income

Run on every change to income, caps, funds or targets:

```
required_total = Σ fund.required_pm + Σ recurring + Σ category caps
headroom       = expected_income − required_total

headroom <  0            → alert 'PLAN_INFEASIBLE'   severity critical
headroom <  income × 0.05 → alert 'PLAN_TIGHT'        severity warn
```

The alert never just says "over". It names the shortfall and offers three concrete fixes, computed:
1. Push the **lowest-priority** fund's `target_date` by N months → `required_pm` drops by ₹X.
2. Reduce that fund's `target_paise` by ₹Y (e.g. a smaller car, a lower down payment).
3. Cut ₹Z from the largest **discretionary** category (kind = `want`).

This is what stops "allocate a huge budget for savings" from being a wish. If ₹50,000/month of savings doesn't fit, the app says so on day one of the month, not on day 28.

### 5.4 Funding waterfall

Money reaching savings — a manual contribution, an auto-contribution, or a month-close surplus — is distributed in this fixed order, each step capped at that fund's `monthly_cap_paise`:

1. **Sinking funds due within 3 months** — non-negotiable; the bill is already coming.
2. **Emergency fund** until `saved >= emergency_fund_months × avg monthly expenses`.
3. **Goals by `priority`**, ties broken by nearest `target_date`.
4. **Remainder** to the longest-horizon active fund.

The waterfall is a pure function — `distribute(amount, funds, settings) → contributions[]` — so it is unit-tested and shown as a preview ("₹12,400 surplus → Emergency ₹5,000, Car ₹7,400") before it is committed.

### 5.5 Per-fund long-term math

```
remaining        = target_paise − saved_paise
months_left      = monthsBetween(today, target_date)
required_pm      = ceil(remaining / max(months_left, 1))

// long horizons need inflation or the target is fiction
inflated_target  = target_paise × (1 + inflation_pct/100) ^ (months_left / 12)
required_pm_real = ceil((inflated_target − saved_paise) / max(months_left, 1))

actual_pm        = mean(net contributions of the last 3 complete months)
eta              = actual_pm > 0 ? today + ceil(remaining / actual_pm) months : null
slippage_months  = eta ? monthsBetween(target_date, eta) : null

health = actual_pm >= required_pm        ? 'on_track'
       : actual_pm >= required_pm × 0.8  ? 'at_risk'
       :                                   'off_track'
```

**Raids.** Withdrawing from a fund writes a negative `fund_contributions` row with a `reason`, recomputes the ETA, and fires `FUND_WITHDRAWAL` showing the delay in months. Nothing is blocked; the cost is made visible.

**Milestones.** Crossing 25 / 50 / 75 / 100% fires one `FUND_MILESTONE` alert each, deduped per fund per threshold.

### 5.6 Big-purchase modelling (car, house)

A car or house goal is not just a savings target — it creates an EMI that reshapes every future month. Model both halves:

```
target_paise = purchase_price × down_payment_pct/100 + one_time_costs
             // one_time_costs = registration, insurance, stamp duty, interiors, brokerage
loan         = purchase_price − (purchase_price × down_payment_pct/100)
r            = loan_rate_pct / 12 / 100
n            = loan_tenure_months
emi          = loan × r × (1+r)^n / ((1+r)^n − 1)
emi_to_income = emi / expected_income × 100
```

The goal detail page then states the consequence in plain numbers:

> ₹12,00,000 car at 20% down = ₹2,40,000 + ₹85,000 costs to save. At ₹18,000/month you're there by **Mar 2028**. The ₹9,60,000 loan at 9.2% over 7 years is an EMI of **₹15,540** — 18% of income. Your EMIs category cap rises from ₹22,000 to ₹37,540, leaving ₹X for everything else.

Guardrails: warn when `emi_to_income > max_emi_to_income_pct` (default 40), or when all EMIs together exceed 50% of income. A **down-payment slider** shows the trade-off live — more down payment means a longer wait and a smaller EMI — which is the single most useful screen in the app before a big purchase.

### 5.7 Monthly goals

"A goal for each month" splits into five measurable types. Each is auto-evaluated — no self-reporting:

| `type` | Example | Evaluated as |
|---|---|---|
| `save_amount` | Save ₹25,000 this month | Σ net fund contributions in month ≥ target |
| `cap_category` | Keep Eating Out under ₹2,000 | category spend ≤ target |
| `reduce_vs_avg` | Cut petrol 15% vs 3-month average | spend ≤ avg × (1 − pct/100) |
| `no_spend_days` | 10 days with zero spend | count(days with no expense) ≥ target |
| `log_streak` | Log something every day | days logged = days elapsed |

- Created at month start from last month's goals where `carry_forward = true`, editable any time.
- Live progress on the dashboard as a compact row of rings; one `MONTH_GOAL_OFF_PACE` alert at ~70% through the month if projection misses.
- Evaluated at month close → `status` = met / missed, `result_value` stored. Streaks ("4 months running under the Eating Out cap") and a yearly met/missed grid in Insights.
- A met `save_amount` goal pushes its amount through the §5.4 waterfall automatically.

### 5.8 Long-term plan screen

One screen that answers "where does this end up":
- Stacked area chart of fund balances month by month, projected from `actual_pm`, with the **required** line overlaid so the gap is visible.
- A timeline with each fund's `target_date` and projected ETA side by side — slippage shown as a bar, not a number to decode.
- Total saved / total committed per month vs income.
- **What-if panel**, recomputing every fund live: income ±, extra ₹X/month, push a date, drop a goal, change down payment. Nothing is saved until "Apply".

---

## 6. Household — two earners, one ledger

### 6.1 Model

Everything is scoped to `household_id`, not `user_id`. This must be in the schema from **Phase 1** — retrofitting household scoping after the expense tables exist is a rewrite, not a migration.

- **Roles**: `owner` (full control, invites, deletes), `member` (full read/write on shared data), `viewer` (read-only — for a parent or an accountant).
- **Join flow**: owner generates an invite link with a token → spouse signs in with Google → joins the household. No password sharing, no second account to manage.
- **Attribution**: every expense carries `paid_by_user_id` and `created_by_user_id`. Who paid and who logged it are different questions and both get answered.
- **Privacy within the household**: `is_private` hides the line's note and payee from the other member (a gift, a surprise) while still counting in household totals. Private is never silently excluded from the maths — that would make the numbers lie.
- **Personal vs shared**: `split = 'personal'` keeps a line out of shared category caps but inside the household's net position. Pocket money stays personal; groceries are shared.

### 6.2 Income and the real "what's left"

```
household_income   = Σ incomes for the month (both earners, all kinds)
committed_savings  = Σ fund contributions (incl. chits — see 6.3)
fixed_commitments  = Σ recurring: rent, loan EMI, church, utilities
variable_spend     = Σ expenses in the 'house' block
extra_spend        = Σ expenses in the 'extra' block
surplus            = household_income − committed_savings − fixed_commitments
                     − variable_spend − extra_spend
savings_rate       = (committed_savings + max(surplus,0)) / household_income × 100
```

Per-person view alongside the household view: each earner's income, what they paid, their personal spend, and their contribution to shared costs — plus a **fair-share line** (`shared_cost × their_income / household_income`) and the resulting settle-up figure. Not to split the marriage into accounts, but so an imbalance is visible rather than felt.

### 6.3 Chits are savings, not expenses (read this twice)

The paper ledger lists VM chit (₹24,000) and Jos Alukkas (₹25,000) inside the monthly outflow block, next to rent and petrol. They are not expenses — they are savings instruments with a payout. Counted as expenses, the savings rate reads 0% while ₹49,000 a month is actually being saved, and every goal in section 5 looks unfunded when it isn't.

So `funds.kind = 'chit'`:
- The monthly payment posts as a `fund_contributions` row, not an `expense` row, and still shows in the commitments list so the month's cash-out view stays honest.
- Track `chit_months_paid / chit_months_total`, expected payout and payout month.
- On payout, the proceeds route through the §5.4 waterfall into goals rather than evaporating into the current account.
- The dashboard separates **cash out** (what leaves the bank) from **expense** (what is consumed). Those are different numbers and conflating them is why the ledger feels like everything is spent.

### 6.4 Sync between two phones

No realtime service. Each client keeps a `last_synced_at` cursor and calls `GET /api/sync?since=<ts>` on focus, on reconnect, and every 60s while open. Rows are returned with `updated_at`; last-write-wins per row, soft deletes propagate as tombstones. Optimistic local write first (Dexie), server reconciles. A "₹2,100 groceries — added by Priya, 4 min ago" toast makes concurrent edits visible instead of mysterious.

---

## 7. Month comparison engine

### 7.1 What gets compared

Any base month against: the previous month, the same month last year, a 3/6/12-month trailing average, or **any month the user picks**. The comparison is a pure function over two month snapshots, cached in `month_comparisons`.

```
for each category:
  base, compare, delta_paise = base − compare, delta_pct
  normalised_daily = amount / days_in_month      // Feb vs March is not like-for-like
classify(delta):
  'new'        compare = 0, base > 0
  'stopped'    base = 0, compare > 0
  'spike'      delta_pct >= 50 or delta > 2σ of the trailing 6 months
  'creeping'   3 consecutive months rising, each < 50%   ← the one nobody notices
  'improved'   delta_pct <= −10
  'flat'       |delta_pct| < 10
```

### 7.2 Answering "why is this month higher?"

A ranked contribution list that accounts for the **whole** delta, rendered as a waterfall: total change at the top, then each category's signed contribution until they sum exactly to the difference. No "spending is up 12%" without the lines that made it so.

Split the answer by block, because the two halves behave differently:
- **Commitments** (rent, loan, chit, church, utilities) — near-constant; any movement here is structural and worth a flag.
- **House** (groceries, veg, non-veg, milk, meds…) — noisy; judge against a trailing average, not last month alone.
- **Extra** (gifts, tickets, clothes) — lumpy and occasional; always reported separately so a ₹15,000 gift does not look like lifestyle inflation.

Example output from the real ledger: *Feb → Mar fell ₹41,800. Jos Alukkas chit ended (−₹25,000), gifts and travel did not repeat (−₹24,000), partly offset by groceries +₹1,100 and fruits & snacks +₹500.*

### 7.3 Category drift

The paper ledger lists "fruits" and "snacks" separately in February and "fruits & snacks" together in March. Unhandled, that reads as one category vanishing and another appearing. Hence `categories.merged_into_id` and `aliases`: comparison resolves every category to its canonical id first, so a rename or a merge never produces a fake delta. Renaming a category offers "apply to history?" and merging two offers a preview of the restated months.

### 7.4 Totals are computed, never typed

The paper ledger's March commitments add to ₹92,600 but are written as ₹96,600 — a ₹4,000 error carried forward; the March house column adds to ₹15,100 against ₹15,000 written. Every total in this app is derived from rows. Import of a hand-written month shows "your total / our total" side by side and asks which is right, so old errors are caught rather than inherited.

---

## 8. Surplus allocation & insight engine

> **Scope, deliberately drawn.** This section produces *education and arithmetic*, not investment advice. No security, scheme or fund is recommended by name, no return is promised, no live market data is used (it would also break the ₹0 constraint). Personalised investment advice in India is a regulated activity under the SEBI (Investment Advisers) Regulations — an app that recommends specific products crosses a line a personal project should not. Every output carries "Not investment advice — figures are illustrative" and prompts a licensed adviser for anything large. What the app *can* do honestly is rank the options by horizon and show the arithmetic.

### 8.1 Surplus ladder

When a month closes with `surplus > 0`, the engine walks a fixed ladder and stops where the money runs out. Each rung states the rule and the number from the user's own data:

1. **Protection gap** — computed from `policies`: flag when term cover < 10× annual income, when the only health cover has `is_employer_provided = true` (it ends with the job), or when a renewal is within 30 days with no sinking fund behind it. With dependents and an active loan this outranks every return, and it is the cheapest gap in the model to close. Employer-provided cover is counted and labelled, never treated as owned.
2. **Emergency fund** — until `emergency_fund_months × average monthly outflow` is held in something instant-access. Based on the ledger's ~₹1.1L monthly outflow, six months is ~₹6.6L.
3. **Debt vs invest** — compare the loan's interest rate against a realistic post-tax return on a comparable-risk option. Prepaying a loan is a guaranteed, tax-free return equal to its rate; show both sides as numbers and let the user decide. Include the prepayment-saves-N-months calculation.
4. **Sinking funds** short of their next due date (§5.4).
5. **Goal-matched by horizon** — this is the core idea, and it is about *horizon*, not about picking winners:

| Money needed in | Characteristic to prioritise | Instrument category (educational) |
|---|---|---|
| < 1 year | Capital safety, instant access | Sweep-in FD, liquid/overnight funds |
| 1–3 years | Low volatility | Short-duration debt, RD, FD |
| 3–5 years | Moderate growth, some volatility tolerable | Hybrid / balanced categories |
| 5+ years | Growth, volatility survivable | Diversified equity index funds via SIP |
| Retirement / tax-bucket | Lock-in accepted for tax treatment | EPF, PPF, NPS — check limits and lock-ins |

6. **Chit payout routing** — a maturing chit is a lump sum; pre-decide its destination so it does not get absorbed into the month.

Each goal from section 5 is tagged with its horizon automatically from `target_date`, so the ladder lands on "the ₹2.4L car down payment is 16 months out → that is a 1–3 year horizon, not an equity one" without the user reasoning it out.

### 8.2 Insight cards — "intellectual ideas" from the user's own numbers

Generated monthly, each card is **an observation + the number + one action**, ranked by rupee impact. Generic advice is banned; every card must cite a figure from this household's data. Rules that produce them:

| Rule | Example on the real ledger |
|---|---|
| Fund-vs-expense misclassification | "₹49,000/month of your outflow is chits — savings, not spend. Your real savings rate is 32%, not 0%." |
| Category concentration | "Non-veg ₹3,000 + fruits & snacks ₹2,500 = 37% of house expenses." |
| Creeping cost | "Electricity 600 → 600 → 700. Up 17% over three months; check the slab." |
| Freed commitment | "Support payment fell ₹20,000 → ₹10,000. That ₹10,000/month is ₹1.2L a year — enough to pull the car goal forward by ~8 months." |
| Ended commitment | "The Jos Alukkas chit stopped after February. ₹25,000/month is unallocated — assign it before it is absorbed." |
| Lumpy month | "February's gifts and travel were ₹24,000, 16% of the month. Three such months a year = a sinking fund of ₹6,000/month." |
| Fixed-cost ratio | "Rent + loan + chit = 60% of income. Above 50% leaves little room for shocks." |
| Variance | "House expenses vary ±₹1,500/month; budget to the 3-month average, not the lowest month." |
| Duplicate-ish | "Groceries and veg both rose this month — check whether items were logged twice." |

Each card can be dismissed, snoozed, or converted into a monthly goal (§5.7) or a fund (§5.1) in one tap. A card never reappears in the same month once dismissed.

### 8.3 Projection

A 12-month forward model from income, commitments, trailing variable spend and planned fund contributions: ending balance per month, the dates goals are reached, and the effect of any what-if applied in §5.8. Shown as one line chart with the goal dates marked. All assumptions listed below the chart and editable — a projection whose assumptions are hidden is a lie with a nice gradient.

---

## 9. Screens

1. **Dashboard** — household toggle (Both / his / hers), **cash out vs expense** split, big remaining-for-month number, safe-to-spend-today, pace chip (on track / at risk / over), weekly check card when pending, category cap bars sorted by `used_pct` desc, last 5 expenses, FAB to add.
2. **Add expense sheet** — amount keypad first (numeric, large), category chips, date (defaults today), payment method, note, quick-repeat of last 3 entries. Target: 3 taps for a routine entry. Works offline.
3. **Expenses** — grouped by day with daily totals, filters (category, method, date range, amount range, tag), search, swipe to edit/delete, CSV export of the current filter.
4. **Budget / Month** — set allocated amount, per-category caps (with "distribute remaining evenly" helper), rollover toggles, copy last month, cap-vs-actual bar list.
5. **Funds** — long-term goals and sinking funds as cards with rings, sorted by `priority`; badges for health (on track / at risk / off track) and for a bill due soon. Detail page: contributions ledger, required vs actual per month, dated ETA, milestone markers, down-payment + EMI panel for a purchase goal, what-if slider, raid with a reason, pause/complete.
6. **Long-term plan** — section 5.8: balance projection, goal timeline with slippage, feasibility banner with the three suggested fixes, what-if panel.
7. **Monthly goals** — this month's goals with live progress rings, met/missed history grid, streaks, add from templates, carry-forward toggle.
9. **Insights** — month trend line, category donut, week-over-week bars, 12-month heatmap, needs vs wants vs EMI vs savings split, savings-rate trend, monthly-goal met/missed grid, top 5 notes, month-over-month deltas.
10. **Alerts** — unread first, grouped by month, swipe to dismiss, deep link to the category.
11. **Compare** — month picker (vs previous / vs any month / vs 3-6-12m average), waterfall of contributors, per-category table with delta ₹ and %, badges for new / stopped / spike / creeping, block tabs (commitments | house | extra), 12-month sparkline per category.
12. **Household** — members and roles, invite link, per-person income entry, who-paid-what, fair-share and settle-up, private-expense toggle.
13. **Surplus** — what's left this month, the ladder (§8.1) with each rung's number, insight cards, 12-month projection, disclaimer footer.
14. **Settings** — categories CRUD (incl. merge + aliases), payees, thresholds, reminder times, week start, PIN lock, push toggle, theme, backup/restore JSON, wipe data.

---

## 10. Value-added features (build in this order of value)

**Tier 1 — build with v1**
- Offline-first: every write queues in IndexedDB, syncs when online, conflict rule = last-write-wins by `updated_at`.
- Recurring/EMI auto-post with a 2-day-ahead "EMI due" alert.
- Safe-to-spend-today number (the single most behaviour-changing metric).
- Savings-first allocation + feasibility check (§5.2, §5.3) — savings is committed before caps are set.
- Sinking funds for known annual bills, so insurance and fees never wreck a month.
- Monthly goal with live progress and automatic evaluation at month close.
- Month-vs-month comparison with the contributor waterfall (§7.2).
- Household mode: two earners, attribution, per-person and combined views.
- Chits tracked as savings, with cash-out and expense shown as separate numbers.
- Paid/pending status per line, with a settled subtotal — the ✓ marks from the paper ledger.
- Quick-add from the PWA shortcut menu and from a push notification action.
- Daily 21:00 nudge if nothing logged that day; streak counter for logging.
- CSV/JSON export + import; full backup/restore so data is never trapped.
- PIN lock on resume (money data is private).

**Tier 2 — immediately after**
- Month-close report (PDF-free, shareable PNG/HTML summary).
- Anomaly detection: flag an expense > 2.5× the category's 90-day median.
- Duplicate guard: same category + amount within 10 minutes → "already logged?" prompt.
- Envelope mode: moving money between category caps mid-month, logged as a transfer.
- What-if goal simulator + "cut ₹X from <category> → goal arrives N months earlier".
- Down-payment / EMI affordability modeller for the car and house goals (§5.6).
- Savings rate as a headline metric (saved ÷ income), tracked month over month.
- Fund raid tracking with the ETA cost shown before confirming.
- Insight cards computed from the household's own figures (§8.2).
- Surplus ladder and 12-month projection (§8.1, §8.3).
- Import a hand-written month and reconcile it against the computed total (§7.4).
- Category forecast: predicted month-end per category from the current run-rate.

**Tier 3 — nice to have**
- Shared view (read-only link with a token) for family.
- Receipt photo attached to an expense, stored as a compressed blob in IndexedDB (no cloud storage cost).
- Voice quick-add via the Web Speech API ("two hundred vegetables").
- UPI reference pasted into the note, parsed for amount.
- Home-screen widget via a maskable-icon shortcut + badging API for unread alerts.

---

## 11. Non-functional requirements

- Lighthouse: PWA installable, Performance ≥ 90 on mobile, a11y ≥ 95.
- Core Web Vitals: LCP < 2.0s on 4G, INP < 200ms, CLS < 0.05.
- Add-expense flow fully usable offline and in airplane mode.
- All money math unit-tested; no floating-point arithmetic anywhere.
- Dark mode, dynamic type, 44px minimum touch targets, keyboard accessible.
- No secrets in the client bundle; Turso token server-side only.
- Every query filtered by `household_id` from the session — never from a client-supplied value.
- No financial figure is ever displayed without the rows it was computed from being reachable in one tap.
- Investment surfaces carry a permanent, non-dismissable "not investment advice" line.
- Soft deletes everywhere; nothing is destroyed without an undo window.

---

## 12. Build phases (each phase ends green and deployable)

### 12.0 Two releases

| | Scope | Phases | Phone access |
|---|---|---|---|
| **Release 1 — Web** | Full product as a responsive web app + installable PWA | 0–18 | Add to Home screen from Chrome (Phase 15) |
| **Release 2 — Mobile** | Capacitor Android shell, native notifications, biometric, signed APK | 19–20 | Real installed app |

Release 1 is the whole product, not a cut-down version. You get it on your phone at Phase 15 as a PWA — icon, offline, push — which is enough for daily use. Release 2 buys native notifications without a push server, fingerprint lock, and an APK you can hand to someone. Start it only once Release 1 has survived a few real months.

**Four rules during Release 1 that make Release 2 cheap.** They cost nothing now and save a rewrite later:
1. **All data access behind `lib/api/client.ts`.** Every fetch goes through one module. Never call an API route directly from a component.
2. **No server components that fetch data, and no server actions.** Pages render client-side against that module; `/api/*` route handlers hold the server logic. A page that fetches on the server cannot be statically exported into an APK.
3. **Auth behind `getSession()`.** One abstraction, cookie-backed today, token-backed in the APK tomorrow.
4. **No `next/image` optimizer, no server-only rendering tricks.** Plain `<img>` with sized assets.

Break these and Phase 19 turns from a day into a fortnight. Keep them and the mobile shell is mostly configuration.

### 12.1 Release 1 — web

Grouped into milestones so something usable exists early, rather than 18 phases before first use.

**M1 · Notebook parity — the paper ledger, computed** *(phases 0–4)*

| Phase | Deliverable | Done when |
|---|---|---|
| 0 | Repo, Next.js + TS + Tailwind, lint/format, CI, Vercel deploy | Blank app live on a URL |
| 1 | Turso + Drizzle schema **household-scoped from the start** (incl. `policies`) + migrations + Appendix A seed incl. A.6 | `drizzle-kit push` clean; Feb–Apr data queryable; forward run-rate matches A.6 |
| 2 | Auth.js Google + household create/invite/join + roles + PIN lock | Two accounts share one ledger; viewer cannot write |
| 3 | Expenses CRUD with paid_by, payee, status, private/personal + add sheet + filters | 3-tap entry; ✓ settled subtotal matches Appendix A |
| 4 | Incomes + month plan + category caps + dashboard (cash-out vs expense) | Numbers match the hand-computed Feb month |

*Gate: you can stop using the notebook. Everything after this is leverage on data you're already capturing.*

**M2 · Control — know when something is off** *(phases 5, 6, 11)*

| Phase | Deliverable | Done when |
|---|---|---|
| 5 | Alert engine + alerts screen + Web Push | Crossing 80% and 100% fires exactly one alert each |
| 6 | Weekly check cron + review card | Review row appears Sunday 08:00 IST, dismissible |
| 11 | Comparison engine + Compare screen + category drift handling (§7) | Feb→Mar waterfall reproduces the Appendix A deltas exactly |

**M3 · Plan — where the money is going long-term** *(phases 7–10, 12–14)*

| Phase | Deliverable | Done when |
|---|---|---|
| 7 | Funds: goals, sinking, **chits**, contributions, per-fund math (§5.5) | required_pm / ETA / health match tests incl. inflation |
| 8 | Savings-first allocation + feasibility + funding waterfall (§5.2–5.4) | Infeasible plan fires the alert with three computed fixes |
| 9 | Monthly goals: 5 types, live progress, month-close evaluation, streaks | Each type evaluates correctly over the seeded months |
| 10 | Big-purchase modeller: down payment, EMI, affordability (§5.6) | EMI matches a known amortisation example to the paisa |
| 12 | Household views: per-person, fair-share, settle-up, sync endpoint (§6) | Two browsers, one ledger, changes appear within 60s |
| 13 | Surplus ladder + protection-gap check + insight cards + projection (§8) | Employer-only health and missing term cover both surface; every card cites a real figure; disclaimer present |
| 14 | Long-term plan screen + what-if engine (§5.8) | Projection and slippage render from real contributions |

**M4 · Finish — make it pleasant and trustworthy** *(phases 15–18)*

| Phase | Deliverable | Done when |
|---|---|---|
| 15 | Offline queue (Dexie) + service worker + **PWA install** | Installed from Chrome; entry made offline syncs on reconnect |
| 16 | Recurring/EMI auto-post + sinking-fund payouts + reminders | EMI posts on its day; insurance pays out of its fund |
| 17 | Insights charts + CSV/JSON export/import + month report | All charts render from real data |
| 18 | Hardening: tests, Lighthouse, a11y pass, error boundaries | Budgets in the NFR section met |

**Release 1 ships when** the §15.1 checklist passes.

### 12.2 Release 2 — mobile

Start after Release 1 has run for a few real months, so the APK wraps a product you've already corrected.

| Phase | Deliverable | Done when |
|---|---|---|
| 19 | Static-export split + `lib/api/client.ts` audit + mobile auth endpoint | `output: 'export'` build runs with zero server-component data fetches |
| 20 | Capacitor Android shell + local notifications + biometric + signed APK | APK on both phones, logs offline, fires the 21:00 nudge |

Two sequencing rules worth obeying regardless: household scoping lands in Phase 1 (retrofitting it is a rewrite), and phases 7–10 are the fund engine — don't jump to charts before that math is tested, since every screen downstream reads those numbers.

---

## 13. Mobile app (installable on your phone)

**Deferred to Release 2.** Read §12.0 first: the four rules there are what the web build must respect so this section is cheap when you get to it. Route A below arrives inside Release 1 at Phase 15; Route B is Release 2.

Two ways to get this on your phone, both from **one codebase**.

### 13.1 Route A — PWA install *(Release 1, Phase 15)*
Chrome on Android → open the Vercel URL → "Add to Home screen". Gets you: own icon, no browser chrome, offline via the service worker, web push. Enough for personal use, zero build pipeline, instant updates.

Needs: `manifest.webmanifest` (name, 192/512 + maskable icons, `display: standalone`, `theme_color`, `shortcuts` for Quick Add), a service worker, and `apple-touch-icon` for iOS.

### 13.2 Route B — Capacitor APK *(Release 2, phases 19–20)*
Same Next.js code, wrapped in a native Android shell. This is what you install as an app, hand to family, or ship to Play Store later.

**Architecture — get this right before Phase 12:**
- The **UI** is a static export (`next build` with `output: 'export'`, all data-fetching client-side via TanStack Query). It ships inside the APK, so the app opens instantly and works offline.
- The **API** stays deployed on Vercel (`/api/*`). The APK calls it over HTTPS at `NEXT_PUBLIC_API_BASE`.
- Therefore: no server components that fetch data, no server actions, no `next/image` optimizer. Keep all data access behind `lib/api/client.ts` so the same code works in browser and APK.

**Auth in the APK:** web OAuth redirects are painful in a webview. Use native Google Sign-In (`@codetrix-studio/capacitor-google-auth`) → send the ID token to `POST /api/auth/mobile` → verify it server-side → return a long-lived session JWT → store it in `@capacitor/preferences` (Keystore-backed). Browser keeps the normal Auth.js cookie flow. One `getSession()` abstraction, two implementations.

**What goes native (and gets better than the PWA):**
| Capability | Plugin | Replaces |
|---|---|---|
| Daily 21:00 nudge, EMI due, weekly check | `@capacitor/local-notifications` | Web Push (no VAPID server needed on device) |
| PIN / fingerprint lock on resume | `capacitor-native-biometric` | PIN screen only |
| Secure token + settings storage | `@capacitor/preferences` | localStorage |
| Quick Add from long-press app icon | `capacitor-app-shortcuts` | PWA shortcuts |
| Share a month report out | `@capacitor/share` | download link |
| Receipt photo | `@capacitor/camera` | file input |
| Unread alert badge | `@capawesome/capacitor-badge` | Badging API |

**Setup:**
```bash
npm i @capacitor/core @capacitor/cli @capacitor/android
npx cap init paisa com.jeyadevan.paisa --web-dir=out
npm run build && npx cap add android && npx cap sync
npx cap open android        # Android Studio → Run on device
```
`capacitor.config.ts`: `webDir: 'out'`, `android.allowMixedContent: false`, and **do not** set `server.url` (that would make it a thin webview — offline breaks and Play Store rejects webview wrappers).

**Getting the APK onto your phone, free:**
1. `cd android && ./gradlew assembleRelease` with a self-made keystore → sideload the APK over USB or Drive. ₹0, no account needed. Good enough for you and family.
2. Play Store (optional): one-time ₹2,100 (~$25) developer fee, then Internal Testing track for up to 100 testers. Only pay this if you want auto-updates and a store listing.
3. iOS: needs a Mac + ₹7,400/yr Apple account. Skip it — on iPhone, use the PWA via Safari → Add to Home Screen.

**Keep the APK honest:** version it from `package.json`, add an `/api/version` check so the app warns when the installed build is older than the API contract, and never break an API route without bumping a version header.

### 13.3 What NOT to do
Don't rewrite the UI in React Native/Expo. You know RN well enough that it's tempting, but it means two UIs, two chart libraries and two test suites for a single-user app. Capacitor reuses the web build, and the only native code you write is plugin calls. Revisit RN only if you later want true background services or a home-screen widget.

---

## 14. Execute in Claude Code

### 14.1 One-time setup

```bash
mkdir paisa && cd paisa
git init
# put this file in the repo root so Claude Code can read it
cp ~/Downloads/EXPENSE_TRACKER_SPEC.md ./SPEC.md
claude
```

Accounts to create first (all free): Turso (`turso db create paisa`), Vercel, Google Cloud OAuth client. Generate VAPID keys with `npx web-push generate-vapid-keys`.

`.env.local`:
```
TURSO_DATABASE_URL=
TURSO_AUTH_TOKEN=
AUTH_SECRET=
AUTH_GOOGLE_ID=
AUTH_GOOGLE_SECRET=
NEXT_PUBLIC_VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
CRON_SECRET=
```

### 14.2 Kickoff prompt (paste into Claude Code first)

> Read SPEC.md end to end, including §12.0 — this is a **web-first build; the mobile shell is Release 2 and must not be started**. Then:
> 1. Write CLAUDE.md capturing the stack, the integer-paise money rule, the folder layout, and the commands for dev/test/migrate/deploy.
> 2. Create a TODO.md breaking SPEC.md section 12 into checkbox tasks per phase.
> 3. Implement Phase 0 only. Stop and show me the diff and the deploy URL.
>
> Constraints: TypeScript strict, no `any`, Zod schemas shared between client and server, money as integer paise, pure functions in `lib/money/*` with Vitest tests, no paid service, no Supabase, no Firebase. Ask before adding any dependency not named in SPEC.md.
>
> Release-2 forward compatibility is mandatory from Phase 0: all data access behind `lib/api/client.ts`, no server components that fetch data, no server actions, auth behind `getSession()`, no `next/image` optimizer. Flag it to me if any phase tempts you to break one of these.

### 14.3 Per-phase prompt (repeat for phases 1→11)

> Implement Phase N from SPEC.md / TODO.md. Before coding, list the files you will add or change and wait for my OK. After coding: run `npm run typecheck && npm run test && npm run lint`, show me what changed, tick TODO.md, and commit as `feat(phase-N): <summary>`. Do not start Phase N+1.

### 14.4 Prompts worth having ready

- **Money math** — "Write Vitest tests for `lib/money/month.ts` first, covering: 31-day month, February, allocated = 0, spend on day 1 only, spend exceeding allocated, and rollover carried in. Then make them pass."
- **Alert engine** — "Implement the alert evaluator per SPEC 4.2. Prove with tests that crossing 80% fires one warn, crossing 100% fires one critical, and re-saving further expenses in the same month fires nothing more. Use the dedupe_key rule."
- **Weekly check** — "Implement `/api/cron/weekly` per SPEC 4.3, guarded by CRON_SECRET, idempotent for the same week_start, plus the dashboard review card. Add `vercel.json` cron config for Sunday 02:30 UTC."
- **Offline** — "Add the Dexie write queue and service worker per SPEC section 10 Tier 1. Write a Playwright test that adds an expense with the network offline and asserts it syncs after reconnect."
- **Seed from the ledger (Phase 1)** — "Seed the database from SPEC Appendix A: three months, both blocks, with chits as funds rather than expenses. Assert in a test that computed monthly totals equal the Appendix 'computed' column, including the two months where the handwritten total was wrong."
- **Household (Phase 2 & 12)** — "Make every table household-scoped and every query filtered by the session's household_id. Add a test that a user from household B cannot read or write household A's rows by id. Then build invite/join and roles."
- **Comparison (Phase 11)** — "Implement `compare(baseMonth, compareMonth)` as a pure function per SPEC 7. Tests must reproduce the Feb→Mar deltas from Appendix A exactly, including the category merge of fruits+snacks, and the waterfall contributions must sum to the total delta."
- **Insights (Phase 13)** — "Implement the §8.2 rule engine. Every card must cite a computed figure — add a test that fails if a card renders without one. No card may name a specific financial product; the disclaimer is non-removable."
- **Funds (Phase 7)** — "Implement `lib/money/funds.ts` per SPEC 5.5 test-first. Cover: months_left = 0, target already met, inflation over 7 years, a withdrawal mid-way, actual_pm = 0 (ETA null), and slippage against target_date. Then the funds CRUD and detail page."
- **Waterfall + feasibility (Phase 8)** — "Implement `distribute(amount, funds, settings)` per SPEC 5.4 as a pure function, and the feasibility check per SPEC 5.3. Tests must prove: a sinking fund due in 2 months is funded before a goal, monthly_cap is never exceeded, the emergency fund stops at its target, and an infeasible plan returns all three fixes with computed amounts."
- **Monthly goals (Phase 9)** — "Implement the five month_goal types per SPEC 5.7 with one evaluator per type behind a shared interface, plus month-close evaluation and the off-pace alert at 70% of the period. Seed a month of expenses in tests and assert met/missed for each type."
- **EMI modeller (Phase 10)** — "Implement the amortisation and affordability math per SPEC 5.6. Verify `emi` against a known example (₹9,60,000 at 9.2% for 84 months) to the paisa, and build the down-payment slider showing wait-time vs EMI trade-off."
- **Mobile split (Phase 19)** — "Audit every route for server-side data fetching and move it behind `lib/api/client.ts` as a client query. Then make `output: 'export'` build clean, keeping `/api/*` deployed separately on Vercel. List anything that cannot be statically exported before you change it."
- **Capacitor (Phase 20)** — "Add the Capacitor Android shell per SPEC 13.2: native Google Sign-In exchanged at `/api/auth/mobile` for a JWT in Preferences, local notifications replacing web push on device, biometric lock on resume, and a signed release APK task. Do not set `server.url`."
- **Review gate** — "Review the last 3 commits for: floating-point money, missing auth on an API route, unindexed query on expenses(user_id, spent_on), missing optimistic rollback, and any `any`. Fix what you find."

### 14.5 Useful commands

```bash
npm run dev            # local
npm run test           # vitest
npm run typecheck      # tsc --noEmit
npx drizzle-kit push   # apply schema to Turso
npx vercel --prod      # deploy
```

---

## 15. Acceptance checklists

### 15.1 Release 1 — web (ships when all true)

- [ ] A routine expense is logged in ≤3 taps, offline, and survives a reload.
- [ ] Dashboard remaining and safe-to-spend-today match a hand-computed month.
- [ ] Crossing 80% of a category cap fires one warn alert; 100% fires one critical and marks the type closed.
- [ ] A weekly check card appears on schedule and can be reviewed, with surplus pushable to a goal.
- [ ] Each fund shows required-per-month, actual-per-month, a dated ETA and a health flag.
- [ ] Savings is committed before category caps; an infeasible plan is flagged with three computed fixes.
- [ ] A surplus distributes through the waterfall in the right order, respecting each fund's monthly cap.
- [ ] Sinking funds accrue monthly and pay out to their linked category when the bill lands.
- [ ] A monthly goal of each of the five types evaluates correctly at month close, with streaks.
- [ ] The car goal shows down payment, EMI, EMI-to-income % and the EMI-cap consequence.
- [ ] Long-term plan screen projects fund balances and shows slippage against each target date.
- [ ] Two accounts share one household; attribution, per-person totals and settle-up are correct.
- [ ] Chits count as savings: cash-out and expense are shown as separate numbers and the savings rate reflects them.
- [ ] Any two months compare, with a waterfall whose contributions sum exactly to the total delta.
- [ ] A renamed or merged category produces no fake delta in comparison.
- [ ] Surplus ladder returns a horizon-matched answer with the household's own figures and the disclaimer.
- [ ] Every insight card cites a real computed figure; none names a financial product.
- [ ] The protection-gap rule flags employer-only health cover and absent term life before any investing rung.
- [ ] No financial figure is hardcoded; anything not entered shows as "not yet entered", never as a guess.
- [ ] Recurring EMIs auto-post on their day with a reminder 2 days prior.
- [ ] Export produces a CSV + JSON that re-imports losslessly.
- [ ] Installable on Android home screen as a PWA; Lighthouse PWA pass, Perf ≥ 90.
- [ ] Usable one-handed on a phone browser — the add-expense sheet especially.
- [ ] The four §12.0 forward-compatibility rules hold across the whole codebase.
- [ ] Monthly bill across Turso + Vercel + Google OAuth = ₹0.

### 15.2 Release 2 — mobile (ships when all true)

- [ ] `output: 'export'` build is clean; no server-component data fetching anywhere.
- [ ] Signed APK installs on both phones, opens offline, and logs an expense with no network.
- [ ] Native daily nudge, EMI reminder and weekly check fire on device without a push server.
- [ ] Biometric lock on app resume; session token in Keystore-backed storage.
- [ ] Web and APK run from the same codebase with no forked UI.
- [ ] Play Store listing remains optional (one-time ~₹2,100 only if you want auto-updates).

---

## Appendix A — Reference data from the paper ledger (seed + test fixture)

Three months transcribed from the existing notebook. Use verbatim as the seed and as comparison-engine test fixtures. The `computed` column is the sum of the rows; `written` is what the notebook recorded.

### A.1 Monthly commitments (block = `commitment`)

| Line | Payee kind | Classify as | Feb 2026 | Mar 2026 | Apr 2026 |
|---|---|---|---|---|---|
| Jos Alukkas | chit | **fund (chit)** | 25,000 | — | — |
| VM chit | chit | **fund (chit)** | 24,000 | 24,000 | 24,200 |
| Rent | institution | expense (need) | 24,000 | 24,000 | 24,000 |
| Loan | lender | expense (emi) | 18,000 | 18,500 | 18,500 |
| Church | institution | expense (giving) | 3,000 | 3,000 | 3,000 |
| Electricity | institution | expense (need) | 600 | 600 | 700 |
| Gas | institution | expense (need) | 1,000 | 1,000 | 1,000 |
| Petrol | — | expense (need) | 1,200 | 1,500 | 1,500 |
| Rajeev | person | expense (support) | 20,000 | 20,000 | 10,000 |
| **computed** | | | **1,16,800** | **92,600** | **82,900** |
| **written in notebook** | | | 1,16,800 ✓ | 96,600 ✗ (+4,000) | 82,900 ✓ |

Of which chits (savings, not spend): Feb ₹49,000 · Mar ₹24,000 · Apr ₹24,200.

### A.2 House expenses (block = `house`)

| Category | Feb | Mar | Apr |
|---|---|---|---|
| Groceries | 2,100 | 3,200 | 2,500 |
| Meds | 800 | 800 | 800 |
| Diaper & wipes | 1,500 | 1,500 | 1,500 |
| Milk | 750 | 800 | 800 |
| Egg | 800 | 800 | 800 |
| Fruits | 1,000 | — | — |
| Snacks | 1,000 | — | — |
| Fruits & snacks *(merged from Mar)* | — | 2,500 | 2,500 |
| Veg | 2,000 | 1,800 | 2,000 |
| Non-veg | 3,000 | 3,000 | 3,000 |
| Water | 700 | 700 | 700 |
| **computed** | **13,650** | **15,100** | **14,600** |
| **written in notebook** | 13,650 ✓ | 15,000 ✗ (−100) | 14,600 ✓ |

The Feb → Mar split of *fruits* and *snacks* into a single *fruits & snacks* is the category-drift test case for §7.3.

### A.3 Extra expenses (block = `extra`)

| Line | Payee | Feb |
|---|---|---|
| Blouse | — | 3,000 |
| Ticket | — | 5,000 |
| Gift | Vinu | 15,000 |
| Gift | Jadwin | 1,000 |
| **computed** | | **24,000** ✓ |

None in March or April — the lumpiness that §7.2 reports separately.

### A.4 Paid / pending marks

The notebook ticks settled items and circles pending ones, then subtotals the ticked group: March ₹8,900 (written ~9,000), April ₹8,400 (written 8,400 ✓). This is `expenses.status` plus a settled subtotal in the list view — reproduce both figures in tests.

### A.5 Month totals

| | Feb | Mar | Apr |
|---|---|---|---|
| Commitments | 1,16,800 | 92,600 | 82,900 |
| House | 13,650 | 15,100 | 14,600 |
| Extra | 24,000 | — | — |
| **Total cash out** | **1,54,450** | **1,07,700** | **97,500** |
| less chits (savings) | 49,000 | 24,000 | 24,200 |
| **True expense** | **1,05,450** | **83,700** | **73,300** |

Feb → Mar is the worked example in §7.2: cash out falls ₹46,750, driven by the Jos Alukkas chit ending (−25,000) and extras not repeating (−24,000), offset by groceries (+1,100) and fruits & snacks (+500).

### A.6 Changes after April 2026 (apply to the seed, keep the historical months intact)

The three transcribed months are history and must import exactly as written. The household's position has since moved, and the seed's *forward* state should reflect it:

| Change | Effect |
|---|---|
| Support payment ("Rajeev") ended | −10,000/mo against the April run-rate, −20,000 against Feb–Mar |
| New medical line, 1,600/mo, **on top of** the existing 800 house meds | Medical totals 2,400/mo = 28,800/yr |
| Extras confirmed at 3–4 months a year | Sinking fund of 7,000/mo (≈84,000/yr), replacing the earlier 8,000 estimate |
| Second chit begins January 2027 | A second `funds.kind='chit'` row; terms still unknown |
| Insurance: employer group health only, no term life | `policies` seeded with one employer-provided health row and no term-life row |

**Forward run-rate after these changes:** 89,100/month cash out · 24,200 of it chit · **64,900 true expense** · plus ~7,000/month of extras. Emergency fund target at six months of true expense including extras: **≈4.3 lakh**.

Still unknown, and needed before the §8 surplus ladder can return real numbers: combined take-home, loan balance / rate / tenure, both chits' value and term, existing EPF / PPF / MF / FD balances, and the car and house targets with dates. Build the app so these are *inputs*, never hardcoded assumptions — the app should show "not yet entered" rather than guess.
