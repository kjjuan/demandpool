# DemandPool

The buyer demo now runs from a hook page through eight campaign opportunities, item comparisons, a delivery-address step, Stripe test payment (or a local mock), and a profile that summarizes multiple joined groups. The genuine Dyson head is the featured reference example, clearly separated from the compatible wholesale replacement. The original **Morning Ritual Coffee** clearing-engine demo remains at its own URL. **Stripe test mode only.**

The buyer pages use the supplied mobile item frame as their visual direction: warm off-white surfaces, deep green typography, rounded product imagery, a compact retail/wholesale comparison, volume tiers, and full-width actions. Product photos and the eight-item research catalog remain in the repository.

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
- **Pages:** `/` is the opening hook, `/campaign` shows eight opportunities, and `/item/[slug]` compares linked retail and wholesale sources. Seven retail listing photos were saved locally. The genuine Dyson page uses a text reference tile because its official image was not acquired. Eligible items link to `/checkout/[slug]` for address and payment, then `/profile` for joined groups and saved subscriptions. The tap aerator's first wholesale quote exceeds retail, so it has no checkout; the genuine Dyson entry is a reference-only comparison. Subscriptions are saved to the demo profile; no emails are sent.
- **Prices:** Most displayed prices and sales counts are from the supplied research snapshot, not a live feed. Dyson's official product page showed S$139 and out of stock when checked on 28 Nov 2026, compared with S$129 in the supplied snapshot. Wholesale quotes exclude shipping, tax, and fees. Compatible products are labeled as such.
- **Buyer test checkout:** With no Stripe keys, the payment step uses a local mock. With `sk_test_` and `pk_test_` keys, it creates an automatically captured Stripe test PaymentIntent. The profile tracks test purchases by a browser-local anonymous session ID; it is a demo, not an authenticated account or fulfillment system.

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

## Buyer demo flow
1. Open `/` for the hook and follow **Explore wholesale campaigns**.
2. Open a campaign. The featured Dyson comparison explains why the genuine part and compatible replacement are different products.
3. On an eligible item, subscribe to updates or choose **Pay & join group**.
4. Enter a Singapore address, continue to payment, then finish the test payment.
5. The profile shows joined groups, saved updates, and a closing hook. Repeat with another eligible item to show multiple groups.

## Clearing-engine demo
1. Open `/item/morning-ritual-coffee` directly. The initial 38 demo buyers clear the **$18** tier.
2. On the item page, **Pay $18.00 & join group** opens the checkout. In mock mode, joining simulates a card hold; with Stripe test keys, use card `4242 4242 4242 4242` to place a real test hold.
3. The buyer count, meter, and remaining people update from the database. Twelve more buyers at $15 unlock the **$15** tier.
4. The existing API still supports supplier onboarding, resetting, seeding, and closing campaigns for settlement demos. These controls are not on the new buyer page.

## Layout
| Path | What |
|---|---|
| `lib/clearing.ts` | Pure clearing function in integer cents (`lib/clearing.test.ts`) |
| `lib/payments.ts` | Stripe wrapper plus mock mode. Idempotency keys on hold/capture/cancel/transfer |
| `lib/campaign.ts` | Seed, reset, snapshot, and `close()` (safe to re-run) |
| `lib/db.ts` | Postgres / PGlite, schema, forward-only status transitions |
| `app/api/*` | Route handlers: state, onboard, commit, seed, reset, close, webhooks |
| `lib/campaign-catalog.ts` | Eight campaign entries, prices, caveats, and source links |
| `app/campaign/page.tsx` | Campaign directory with the featured Dyson comparison |
| `app/item/[slug]/page.tsx` | Reusable item comparison and action template |
| `app/checkout/[slug]` | Address and Stripe test or mock payment flow |
| `app/profile/page.tsx` | Session-local purchase and subscription summary |
| `app/api/demo/*` | Buyer demo orders and saved subscriptions |
| `app/item/morning-ritual-coffee/page.tsx` | Item page: retail comparison, live price, tiers, and checkout |
| `app/page.tsx` | Opening hook |

Campaign states: `OPEN → CLEARING → SETTLED | CANCELLED | SHORTFALL`. `SHORTFALL` means captures failed and captured units fell below the MOQ, so transfers are held back.
