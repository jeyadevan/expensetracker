# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Responsive web app, installable as a PWA (Release 1). A Capacitor Android shell of the same build is Release 2 and not started; its design language stays the web's.

## Users

- **Primary: the two adults of one household** (the Jeyadevan family), both earning. Each logs expenses **on the spot, on their own phone**, right after paying: at the shop, after a UPI payment, one-handed. Entry speed is the core job: a routine expense in three taps, working offline.
- The same two people plan at a larger screen: setting the month's caps and income, reviewing the weekly check, comparing months, deciding what to do with a surplus, tracking long-term goals (car, house).
- **Secondary: an older parent as a read-only viewer** (role `viewer`). Reads, never writes; needs plain words and figures that are easy to read.
- An accountant viewer is possible by role but is not a confirmed audience.

## Product Purpose

Paisa replaces the household's paper notebook ledger and makes it answer the questions a notebook cannot: how much has been spent today / this week / this month; which expense type is about to break its cap; whether the month is on track; when the car and house goals arrive at the current pace; whether the multi-year plan is feasible on this income; how this month differs from last and which lines moved; and, across both salaries, what is actually left and what to do with it.

Success: the notebook is no longer needed (SPEC M1 gate), savings are committed before spending rather than left to chance, and the household sees problems on day one of a month, not day 28.

## Positioning

- **Chits are savings, not expenses.** The household's chits (VM chit, Jos Alukkas, Chit II from Jan 2027) post as fund contributions, so *cash out* and *true expense* are always shown as two different numbers. A generic tracker shows a 0% savings rate here.
- **Savings first.** Committed savings and fixed costs come off the income before category caps are set; an infeasible plan is flagged with three computed fixes, never just "over".
- **Every total is computed from rows, never typed.** It was built from three transcribed notebook months that contained two hand-addition errors, which the app catches.
- **Two earners, one ledger:** who paid, who logged, fair share and settle-up, with private lines that still count in the totals.
- Education and arithmetic only on money decisions: no product is recommended, no return promised (SEBI line).

## Operating Context

- Logging happens on phones in shops and at home; planning and review at a laptop. The weekly check lands Sunday 08:00 IST; a 21:00 IST nudge fires if nothing was logged that day; month close runs on the 1st.
- The paper ledger's structure carries over: three blocks (**commitments**, **house**, **extra**) and the ✓ settled / ○ pending marks.
- Indian context throughout: INR, Indian digit grouping (₹1,16,800), IST, UPI as the default payment method, chits, EMIs, church giving, family support payments.
- Two phones stay in sync without a realtime service (refresh on focus / reconnect / every 60 s), with "added by …" notices.

## Capabilities and Constraints

- Built and verified: expenses (offline-first), category caps with 80% / 100% alerts, month plan (savings-first / spend-first), funds (goals, sinking funds, emergency, chits) with required vs actual per month and ETA, funding waterfall, big-purchase EMI planner, monthly goals (five types), month comparison with contributor waterfall, household fair share, surplus ladder with protection-gap check, insight cards, long-term projection with what-if, weekly check, recurring auto-post, JSON/CSV export and restore, PIN lock, web push.
- Money is integer paise everywhere; rates are basis points; no floating-point money maths. Every figure must be reachable to the rows it came from in one tap.
- ₹0 running cost: Turso, Vercel Hobby, Google OAuth free tiers. No Supabase, no Firebase, no paid service.
- **English only** for the interface.
- Release-2 forward compatibility is mandatory: all data access through `lib/api/client.ts`, client-rendered pages, auth behind `getSession()`, no `next/image`.
- Unknown inputs display as "not yet entered", never as an estimate.
- **Undecided / not yet entered:** combined take-home income, loan balance / rate / tenure, both chits' value and term, existing EPF / PPF / MF / FD balances, the car and house targets and dates, term-life cover.

## Brand Commitments

- Name: **Paisa** (SPEC title). Product owner: Jeyadevan.
- Voice: plain and factual, figures first; observations cite the household's own numbers, never generic advice. "Not investment advice" disclaimer is permanent and non-dismissable on investment surfaces.

## Evidence on Hand

- `SPEC.md` (full build spec) and its Appendix A: three real notebook months (Feb–Apr 2026) plus the May 2026 changes, transcribed in `lib/seed/appendix-a.ts` and loaded by `npm run db:seed`.
- No testimonials, customers, logos, press or photography exist; none may be invented. Income and goal targets are absent and must stay marked as such.

## Product Principles

1. **Logging must be faster than the notebook.** Three taps, one hand, offline; anything that slows the add-expense path needs a strong reason.
2. **Show the arithmetic.** Every number leads to the rows behind it; computed beats typed; no figure without its source.
3. **Name the problem early, with a fix.** Warnings come at 80%, on day one, with computed options — not a red total at month end.
4. **Savings are a commitment, not a remainder.** Cash out and expense are never conflated.
5. **Never guess.** Missing facts say "not yet entered"; nothing about the household's finances is assumed.

## Accessibility & Inclusion

- WCAG 2.2 AA as the floor; 44 px minimum touch targets; keyboard reachable; reduced-motion respected.
- An **older parent may use read-only access**: plain words over jargon (or jargon explained, e.g. "chit", "EMI", "sinking fund"), comfortably large figures, and screens that read correctly for a `viewer` without edit controls.
- One-handed phone use while out shopping is the norm for logging.
