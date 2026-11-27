# DemandPool

Shoppers set the price together. Each buyer places a card hold at their max price. When the campaign closes, the clearing engine picks the lowest supplier tier that held demand can afford, and every buyer pays that one price. Built for Hack the Halls: Stripe Connect. **Stripe test mode only.**

Next.js 16 (App Router) · Postgres (Neon on Vercel, embedded PGlite locally) · Stripe Connect (Accounts v2, manual-capture PaymentIntents, separate charges and transfers).

**Live (Vercel, auto-deploys from `main`):** see the project's Domains in the Vercel dashboard.

## Run locally

```bash
npm install
cp .env.example .env.local   # leave Stripe keys empty for mock mode
npm run dev                  # http://localhost:3000
npm test                     # clearing-engine tests (Node's built-in runner)
```

- **Mock mode** (no Stripe keys): every Stripe call is simulated, so you can rehearse offline.
- **Test mode** (`sk_test_` + `pk_test_`): real sandbox calls. The app refuses live keys.
- **Database:** with no `DATABASE_URL`, the app uses PGlite (Postgres in WASM) saved to `./.pglite`. No setup needed.
- **Local webhooks:** `stripe listen --forward-to localhost:3000/api/webhooks`, then put the `whsec_...` in `STRIPE_WEBHOOK_SECRET`.

## Deploy (Vercel)

Every push to `main` deploys to production automatically. Other branches and PRs get preview URLs.

One-time setup in the Vercel project:
1. **Storage → Neon Postgres.** This connects a database and sets `DATABASE_URL`. Tables are created on first request.
2. **Settings → Environment Variables:** `STRIPE_SECRET_KEY` and `STRIPE_PUBLISHABLE_KEY` (test keys), then redeploy.
3. Open the site and click **Register webhooks** in the banner. This creates the Stripe webhook endpoints for the deployment and stores their signing secrets in the database.

Holds still sync without webhooks: after the card is confirmed, the page fetches the PaymentIntent from Stripe directly.

## Stripe setup notes
- Use an **SG** sandbox platform. Separate charges and transfers needs the platform and supplier in the same region.
- `CONNECT_API=v2` (default) uses Accounts v2: Express dashboard, `recipient` configuration with `stripe_transfers` requested, and the platform collecting fees and losses.
- `CONNECT_API=v1` is the fallback. Enable **Accounts v1 support** in Connect settings first. It requests `transfers` and `card_payments`.
- The pitch doc passes `configurations: ["recipient"]` on the v2 Account Link. stripe-node 23 has no such field, so it's left out (see `lib/payments.ts`).

## Demo script (from "Reset: demo")
1. **Onboard supplier** opens Stripe-hosted onboarding. On return, the app re-fetches the account, because reaching the return page doesn't mean onboarding is complete.
2. 990 seeded buyers are in, and the price shows **$4.50** (D($4) = 990 < 1,000).
3. **Join** with max $5, qty 1, card `4242 4242 4242 4242`. Status becomes `requires_capture` (HELD).
4. **+10 buyers at $4** brings D($4) to 1,001, and the price animates down to **$4.00**.
5. **Close campaign**: freeze → clear → capture `amount_to_capture=400` → re-check MOQ → transfer with `source_transaction`.
6. **Reset: no tier clears** → join → close. Every hold is cancelled and nobody is charged.

## Layout
| Path | What |
|---|---|
| `lib/clearing.ts` | Pure clearing function in integer cents (`lib/clearing.test.ts`) |
| `lib/payments.ts` | Stripe wrapper plus mock mode. Idempotency keys on hold/capture/cancel/transfer |
| `lib/campaign.ts` | Seed, reset, snapshot, and `close()` (safe to re-run) |
| `lib/db.ts` | Postgres / PGlite, schema, forward-only status transitions |
| `app/api/*` | Route handlers: state, onboard, commit, seed, reset, close, webhooks |
| `app/page.tsx` | One-page UI: polling, demand meter, Payment Element |

Campaign states: `OPEN → CLEARING → SETTLED | CANCELLED | SHORTFALL`. `SHORTFALL` means captures failed and captured units fell below the MOQ, so transfers are held back.
