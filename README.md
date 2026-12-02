# Paisa

A household expense checker built from [SPEC.md](SPEC.md). It is a responsive web app that installs as a PWA, and it runs at ₹0/month on free tiers.

- Savings are committed first, and a plan that doesn't fit the income is flagged with three computed fixes.
- Chits count as savings, so "cash out" and "expense" are shown as separate numbers.
- Category caps fire one warning at 80% and one critical alert at 100%. A capped category still accepts entries, with a confirm tap.
- Funds (goals, sinking funds, chits) each show required vs actual per month, a dated ETA and slippage. Car and house goals include an EMI planner.
- Months can be compared with a waterfall of the lines that moved, including merged categories.
- Two earners share one ledger with fair-share and settle-up figures. Entries made offline sync when the phone reconnects.

## Run it locally (no accounts needed)

```bash
npm install
cp .env.example .env.local      # AUTH_DEV_LOGIN=1 and a local SQLite file are the defaults
npx auth secret                 # or put any random string in AUTH_SECRET
npm run db:seed                 # loads the Feb–Apr 2026 paper ledger from SPEC Appendix A
npm run dev
```

Open http://localhost:3000 and choose **Sign in (dev)** as `owner@paisa.local`. The seeded data covers Feb–Apr 2026, and the dashboard offers a jump to it.

## Go live (free tiers)

1. **Turso**: run `turso db create paisa`, then `turso db show paisa --url` and `turso db tokens create paisa`. Put the results in `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`, then run `npm run db:migrate`. To start from the ledger, run `SEED_OWNER_EMAIL=you@gmail.com npm run db:seed`.
2. **Google OAuth**: create a Web client in Google Cloud and add the redirect URI `https://<your-domain>/api/auth/callback/google`. Set `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`.
3. **Web Push**: run `npx web-push generate-vapid-keys`, then set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`.
4. **Vercel**: run `npx vercel link`. Add all the env vars above plus `AUTH_SECRET` and `CRON_SECRET`, and **leave `AUTH_DEV_LOGIN` unset**. Then run `npx vercel --prod`. The crons are defined in `vercel.json`: a nightly job at 00:30 IST, a 21:00 IST nudge, and the weekly check on Sunday at 08:00 IST.
5. **On your phone**: open the URL in Chrome and choose **Add to Home screen**.

## Tests

```bash
npm run typecheck && npm run lint && npm test     # 76 unit + DB-backed integration tests
PW_CHANNEL=msedge npm run test:e2e                # happy path + offline-sync e2e
```

[CLAUDE.md](CLAUDE.md) holds the project rules and [TODO.md](TODO.md) tracks build status by phase.
