# Paisa — working notes for Claude Code

Household expense checker PWA. **SPEC.md is the source of truth**; TODO.md tracks what is built.
Release 1 = web + installable PWA. Release 2 (Capacitor APK) is **not started — do not start it** without being asked.

## Stack
Next.js 15 (App Router) · TypeScript strict · Tailwind v4 · Recharts · Turso/libSQL + Drizzle · Auth.js v5 (Google, JWT sessions) · Dexie offline queue · TanStack Query + Zustand (UI state only) · Zod · Web Push (VAPID) · Vitest + Playwright.
No paid services, no Supabase, no Firebase. Ask before adding a dependency not named in SPEC.md.
(Added beyond SPEC, flagged: `tsx` for scripts, `server-only` guard. shadcn/ui was replaced by a small hand-written `components/ui.tsx` to avoid pulling Radix.)

## Design system (dealt by taste-skill 2.5.1 — keep it, don't re-pick by taste)
Palette cool-white-slate (ground #ecf0f2, cards #f7f9fa, ink #1f3038, action teal #0d7480; dark = the dealt inverse) · IBM Plex Sans + Plex Mono via `next/font` · radius sharp (4/6/8) · buttons "arrow": one solid primary per view, every other button is the underlined text secondary; the arrow glyph only on buttons that navigate (`go` / `data-go`).
Tokens, buttons, cards, fields, chips, keys, the segmented indicator and all hover/press/focus numbers live in `app/globals.css` (ported from the kit's motion.css). Linked cards lift 2px (`a.card` / `.card--link`); colour only for state (good/warn/bad, always with a word or glyph); nothing under 13px; line icons in `components/icons.tsx`; charts use the validated `--series-N` palette (no violet).

## Loading & speed
- Every screen query is defined once in `lib/queries.ts` (`Q.*`); screens call `useQuery(Q.x(...))`. `prefetchRoute()` uses the same definitions on nav hover/focus/touch, on idle (Expenses, Funds, Budget) and for the current route in parallel with `/api/me` — so a new screen must get an entry in both `Q` and `prefetchRoute`, or it loses the head start.
- Loading states are shaped skeletons (`components/skeleton.tsx`): `<Loading variant="dashboard|list|cards|chart|form|detail|page" />`, `ShellSkeleton` on first load (shape picked per path via `SCREEN_SKELETON`), `app/(app)/loading.tsx` for route changes. Skeletons appear only after 120ms; month-keyed queries keep the previous month on screen, dimmed (`.is-refreshing`), instead of flashing.
- Navigation feedback starts on the click (`components/nav-progress.tsx`): any same-site link to another path sets `useUI.navTo` → top progress bar runs, nav highlight moves at once, and after 150ms the shell shows that screen's `ScreenSkeleton` (old screen kept mounted, hidden). Cleared when the pathname changes (20s safety). Don't add per-link spinners; this covers every `<Link>`.
- `next dev` compiles each route on first visit (0.6–2.6s per API route, ~15s cold start). For daily use run `npm run serve` (production build): API 15–90ms, screens ~70–160ms.

## In-app guide
`lib/guide.ts` holds the Guide screen's content (sections, "Where do I…?" finder, glossary) and `SCREEN_HELP`, which maps each screen to its section for the "How this screen works" link (`PageHeader help=…`). **When a screen's behaviour or labels change, update its guide section in the same change** — the guide is written in plain words for every household member, including a read-only parent. The Home "Get started" checklist (`components/get-started.tsx`) ticks only from real data.

## Money rules (non-negotiable)
- Money is **integer paise** everywhere (`amount_paise`). Rates/percentages are **integer basis points** (`*_bps`, 920 = 9.2%).
- No float arithmetic on money. Use `lib/money/paise.ts` (`divFloor`, `divCeil`, `divRound`, `mulDiv`, `bps`, `parsePaise`, `parseBps`, `formatINR`).
  EMI and inflation use BigInt fixed-point (`lib/money/fixed.ts`) and convert back to paise once.
- All calculations are pure functions in `lib/money/*.ts` with Vitest tests. **UI never does arithmetic inline.**
- Totals are always derived from rows, never typed. Unknown inputs are `null` → UI shows "not yet entered", never a guess.

## Release-2 forward-compat rules (SPEC §12.0) — keep them
1. All data access goes through `lib/api/client.ts`. Components never call `fetch` or `/api/*` directly.
2. No server components that fetch data, no server actions. Pages are `"use client"`; logic lives in `/api/*` route handlers.
3. Auth only via `getSession()` in `lib/server/session.ts` (cookie today, Bearer token for the APK later).
4. No `next/image` (ESLint blocks it); `images.unoptimized = true`.
Dynamic detail pages use query strings (`/fund?id=…`, `/join?token=…`) so they stay statically exportable.

## Security rules
- Every route uses `route()` from `lib/server/http.ts`: auth, `household_id` **from the session only**, viewer = read-only (`write: true`), owner-only (`owner: true`).
- Every query filters by `household_id`. Cross-household access returns 404 (see `lib/server/routes.test.ts`).
- Cron routes use `cronRoute()` (Bearer `CRON_SECRET`). Turso token is server-only.
- Soft deletes (`deleted_at`) everywhere; expenses have undo.

## Layout
```
app/(app)/*          client pages (dashboard, expenses, budget, funds, fund, plan, goals, compare,
                     surplus, insights, household, alerts, settings, more)
app/login|onboarding|join   public pages
app/api/**           route handlers (thin) → lib/server/*
lib/money/*          pure money math + tests (the part that must be exactly right)
lib/server/          data.ts (household-scoped loaders, alert evaluation), jobs.ts (recurring,
                     weekly, month close, nudge), http.ts (route wrapper), session.ts, push.ts
lib/api/client.ts    the only data-access module for the UI; types.ts = response shapes
lib/offline/queue.ts Dexie write queue (offline-first expense writes, idempotent by client id)
lib/seed/            appendix-a.ts (SPEC Appendix A verbatim), seed.ts, fixtures.ts
drizzle/schema.ts    schema (household-scoped); drizzle/migrations = generated SQL
components/          ui.tsx, charts.tsx, app-shell.tsx, add-expense.tsx, providers.tsx, …
public/sw.js         service worker (shell cache, offline nav, push)
e2e/                 Playwright (happy path + offline sync)
```

## Commands
```bash
npm run dev            # http://localhost:3000 (dev sign-in when AUTH_DEV_LOGIN=1)
npm run typecheck      # tsc --noEmit
npm run lint           # eslint .
npm test               # vitest (wrapper normalises Windows drive-letter case)
npm run test:e2e       # playwright; locally: PW_CHANNEL=msedge npm run test:e2e
npm run db:generate    # drizzle-kit generate after editing drizzle/schema.ts
npm run db:migrate     # apply migrations to TURSO_DATABASE_URL
npm run db:seed        # migrate + seed SPEC Appendix A (SEED_OWNER_EMAIL=you@gmail.com)
npm run db:reset       # delete the LOCAL file db only
npx vercel --prod      # deploy (set env vars in Vercel first)
```
Windows note: vitest must run from an upper-case drive path (`C:\…`); `npm test` handles it via `scripts/vitest.mjs`.

## Per-phase workflow (SPEC §14.3)
List files to change → wait for OK → implement → `npm run typecheck && npm test && npm run lint` → tick TODO.md → commit `feat(phase-N): …` (only when the user asks to commit).

## Spec deviations (deliberate)
- Rates stored as bps (`loan_rate_bps`, `inflation_bps`, `down_payment_bps`) instead of `*_pct` floats.
- Extra columns: `household_id` on budgets/month_plans/fund_contributions; `fund_id`/`payee_id`/`start_on` on recurring_rules; `warn_pct`/`critical_pct` on categories; loan balance/rate on settings; `push_subscriptions` and `insight_states` tables.
- Month close runs on the 1st (00:30 IST) for the previous month rather than on the last day.
- §7.2 prose says Feb→Mar "fell ₹41,800"; Appendix A rows sum to **₹46,750** — tests assert 46,750.
- Trailing averages use the most recent months *that have data* (pre-ledger months don't count as ₹0).
- Creeping-cost needs ≥10% rise over 3 months (below 10% is "flat" per §7.1); max 3 such cards.
