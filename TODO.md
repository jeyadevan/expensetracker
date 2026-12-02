# TODO — SPEC §12 by phase

Legend: `[x]` done and verified · `[~]` partly done (note says what is missing) · `[ ]` not started.
Verification: `npm run typecheck && npm test && npm run lint` (76 unit/integration tests), `npm run test:e2e` (2 e2e), `next build` clean.

## M1 · Notebook parity
### Phase 0 — scaffold
- [x] Next.js 15 + TS strict + Tailwind v4, ESLint (no `any`, no `next/image`)
- [x] CI workflow (`.github/workflows/ci.yml`: typecheck, lint, unit, build)
- [ ] Vercel deploy + live URL — needs your Vercel account (`npx vercel link && npx vercel --prod`)

### Phase 1 — schema + seed
- [x] Drizzle schema, household-scoped from the start, incl. `policies`; migration `0000_init`
- [x] Appendix A seed (3 months, chits as fund contributions, merged fruits+snacks, ✓/○ marks)
- [x] A.6 forward state: recurring rules (Rajeev ended, +₹1,600 medical), Chit II (Jan 2027), Gifts sinking ₹7,000, employer-only health, no term life
- [x] Tests: computed vs written totals (both notebook errors caught), cash out vs true expense, forward run-rate 89,100 / 24,200 / 64,900, emergency ≈ ₹4.31L
- [ ] `drizzle-kit push` against real Turso — needs `turso db create paisa` + token

### Phase 2 — auth + household
- [x] Auth.js v5 Google provider (JWT sessions) + local dev sign-in (env-gated, never in production)
- [x] Household create (blank or ledger), invite links (7-day, single-use, optional email lock), join, roles owner/member/viewer
- [x] Viewer cannot write; cross-household access returns 404 (tests)
- [x] 4-digit PIN lock on resume (scrypt hash)
- [ ] Verify real Google OAuth end-to-end — needs Google Cloud OAuth client

### Phase 3 — expenses
- [x] CRUD with paid_by, payee, status ✓/○, private, personal; soft delete + undo
- [x] Add sheet: keypad first, category chips (most-used first), quick-repeat of last 3 → 3 taps
- [x] Filters (month, category incl. merged, method, status, amount range, paid-by, note search), day groups + totals, CSV export
- [x] Settled ✓ subtotal (A.4: Mar ₹8,900, Apr ₹8,400)

### Phase 4 — month plan + dashboard
- [x] Incomes per earner; month plan (savings-first / spend-first); category caps with rollover; copy last month; suggest from 3-month avg; distribute evenly
- [x] Dashboard: remaining, safe-to-spend today, pace chip, cash out vs expense, cap bars, last 5, goal rings, streak, Both/his/hers toggle
- [x] Feb numbers match hand-computed Appendix A.5 through the API (integration test)

## M2 · Control
### Phase 5 — alerts
- [x] Cap alerts 80% warn / 100% critical, once per threshold per month (dedupe_key unique index); closed category needs confirm + tags `over_cap`
- [x] Alerts screen (unread first, by month, dismiss, deep link); badge count (Badging API)
- [x] Web Push sender + subscribe UI + SW push handler — [ ] needs VAPID keys to test on a phone
- [~] Per-category threshold overrides: schema + logic done, no UI yet

### Phase 6 — weekly check
- [x] `/api/cron/weekly` (CRON_SECRET, idempotent per week_start), `vercel.json` Sunday 02:30 UTC
- [x] Dashboard card: spend vs plan, worst category, biggest expense, caps crossed, suggested cut, streak; "Reviewed" + push surplus to a fund
- [~] `weekly_review_day` setting is stored but the cron is fixed to Sunday

### Phase 11 — comparison
- [x] `compareSnapshots` pure fn: new/stopped/spike(≥50% or >2σ)/creeping/improved/flat, normalised daily, merged-category resolution
- [x] Compare screen: vs prev / yoy / 3-6-12m avg / any month, waterfall, block tabs, 12-month sparklines, cached in `month_comparisons`
- [x] Feb→Mar = −₹46,750, contributions sum exactly, no fake fruits/snacks delta (tests)
- [~] Rename offers "apply to history?" / merge preview of restated months — merge works (with confirm) but no preview

## M3 · Plan
### Phase 7 — funds
- [x] Goals, sinking, emergency, chits (payments are fund contributions), per-fund math: required_pm, inflation-adjusted, actual_pm (3 complete months), ETA, slippage, health
- [x] Raids with reason + ETA-delay preview + FUND_WITHDRAWAL alert; 25/50/75/100% milestone alerts
- [x] Funds screen + detail (ledger, required vs actual chart, settings, pause/complete)

### Phase 8 — savings-first + feasibility + waterfall
- [x] `monthPlan`, `feasibility` with three computed fixes (push date N months, reduce target ₹Y, cut largest want ₹Z), PLAN_INFEASIBLE / PLAN_TIGHT alerts
- [x] `distribute()` waterfall with preview/commit; caps respected; emergency stops at target (tests)

### Phase 9 — monthly goals
- [x] 5 evaluators behind one interface, live rings, off-pace alert after 70%, month-close evaluation, carry-forward, streaks, 12-month met/missed grid
- [~] A met `save_amount` goal auto-pushing through the waterfall — not wired (manual "Distribute money" exists)

### Phase 10 — big purchase
- [x] EMI to the paisa (₹9,60,000 @ 9.2% × 84 = ₹15,543.13), affordability guardrails, down-payment slider + trade-off table, EMI-cap consequence

### Phase 12 — household + sync
- [x] Per-person income, paid, personal, fair share (income-weighted, sums exactly), settle-up
- [x] `/api/sync?since=` cursor sync on focus / reconnect / 60s, tombstones, "added by X, N min ago" toast
- [ ] Two real browsers/phones test — do once deployed

### Phase 13 — surplus + insights
- [x] Surplus ladder (protection gap → emergency → debt vs invest → sinking → horizon-matched goals → chit routing), permanent disclaimer
- [x] Protection gap flags employer-only health + missing term life (tests)
- [x] 9 insight rules, every card cites a figure, banned-product test, dismiss/snooze/convert
- [~] "Convert to fund" opens Funds rather than a prefilled form

### Phase 14 — long-term plan
- [x] Stacked fund projection with required overlay, target-vs-projected timeline with slippage bars, what-if (income ±, extra/month, push, drop) live via the same pure fn, Apply

## M4 · Finish
### Phase 15 — offline + PWA
- [x] Dexie write queue, idempotent replay, flush on reconnect/focus (e2e test passes offline → online)
- [x] Service worker (shell cache, offline navigation, push), manifest with Quick Add shortcut, icons incl. maskable + apple-touch
- [ ] Install from Chrome on Android — do after deploy (SW registers in production builds only)

### Phase 16 — recurring + sinking payouts + reminders
- [x] Recurring auto-post (expenses or chit contributions), 2-day EMI_DUE alert, idempotent (test)
- [x] Sinking-fund payout when a bill lands in its linked category
- [x] Nightly cron (recurring, authoritative alerts, goal pace, month close on the 1st); 21:00 IST nudge cron
- [~] `daily_reminder_at` setting stored; cron fixed at 21:00 IST

### Phase 17 — insights, export, report
- [x] Insights charts: expense vs savings, cash-out trend, categories, needs/wants/EMI, savings rate, week-over-week, 12-month heatmap, top notes
- [x] JSON backup (lossless, idempotent restore) + CSV export
- [~] Month report stored as JSON on close; no shareable PNG/HTML view yet
- [ ] Import a hand-written month with "your total / our total" reconcile (§7.4)

### Phase 18 — hardening
- [x] Unit + integration + e2e tests; error states; soft deletes; security headers
- [ ] Lighthouse (PWA, Perf ≥ 90, a11y ≥ 95) — run against the deployed URL
- [ ] Wipe-data action in Settings

## Tier 2/3 not yet built
- [ ] Envelope transfers between caps · [ ] per-category month-end forecast · [ ] shared read-only link
- [ ] receipt photo · [ ] voice quick-add · [ ] UPI reference parsing

## Release 2 (do not start until asked)
- [ ] Phase 19 static-export split + `/api/auth/mobile` · [ ] Phase 20 Capacitor shell, local notifications, biometric, signed APK
