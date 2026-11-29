# DemandPool

DemandPool is a community-led group-buying demo for the Stripe Connect hackathon. The buyer interface is branded **The Collective**. Buyers propose products, follow campaigns, and set a maximum price once a supplier quote opens for purchasing. The platform runs approval, tier clearing, final capture, partner settlement, and collection.

The current buyer journey and page responsibilities are in [`docs/UX-FLOW.md`](docs/UX-FLOW.md). [`docs/SINGAPORE-BUYER-GOAL.md`](docs/SINGAPORE-BUYER-GOAL.md) defines the purchase, payment and pickup system. [`docs/EXPERIENCE-REDESIGN.md`](docs/EXPERIENCE-REDESIGN.md) explains the marketplace and account redesign. [`docs/IMPLEMENTATION-PLAN.md`](docs/IMPLEMENTATION-PLAN.md) lists the workstreams, API contracts, invariants and live verification gate.

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

Set a private `DEMO_ADMIN_KEY` in `.env.local` and enter it at `/platform`. Leave both Stripe keys empty for the mock. Use Node 22.15 or newer. The default database is local PGlite. Set `DATABASE_URL` for Postgres, including hosted deployments that need durable state.

Local demo records live in `.pglite/`. If an interrupted run leaves PGlite unable to start, stop the dev server, move `.pglite/` into `.pglite-backups/` to preserve it, then start again for a fresh local database. The backup is ignored by Git and is not deleted automatically.

For the Stripe sandbox, set `STRIPE_SECRET_KEY` and `STRIPE_PUBLISHABLE_KEY` to test-mode keys from the same Singapore Connect platform account. The app rejects Stripe live-mode keys. Use `stripe listen --forward-to localhost:3000/api/webhooks` and set the supplied `STRIPE_WEBHOOK_SECRET`. On a public HTTPS deployment, the platform screen can register webhooks instead. Use **Connect partner** and complete the Stripe-hosted test onboarding. Check that transfers are active before rehearsing. Accounts v2 is the default. Set `CONNECT_API=v1` and enable v1 support in Stripe if the sandbox uses v1.

Run `npm run close:worker` in a second terminal for deadline-based execution. Set `DEMO_WORKER_URL` to the running app's origin if it differs from `http://localhost:3000`. A hosted scheduler can instead make repeated authenticated `POST /api/hosted/close-due` calls with `x-demo-admin-key`. A tick handles one eligible campaign, and subsequent ticks handle retries and other campaigns. The admin screen also supports deadline close, a rehearsal-only early close, and active cancellation that releases outstanding holds.

## Rehearse the demo

1. **Discover demand.** The home page and Discover show platform and member demo campaigns at active, sourcing and interest stages. Open a forming group and select **I’m interested**. Check Activity → Following. The platform screen can still add the wireless mini humidifier sample with **Load sample campaign**.
2. **Create a campaign.** Search for a different product and create a campaign. Use the retailer URL and confirm name and variant, or enter the details manually. Known retailer links can prefill the title. The creator sees **In review** in Activity → Created.
3. **Approve and source.** In `/platform`, approve the request. It becomes public and the creator is subscribed automatically; Activity shows an approval update. Select **Start sourcing**. Use the default quote with a S$7.90 demo retail reference and tiers of 100 units at S$5 and 1,000 at S$4. Select **Seed 998 simulated units** and activate purchasing. Subscribers see a new Activity update.
4. **Unlock S$4.** Use two browser profiles or separate browsers to create independent buyer sessions. Buyer A authorises S$5 for one unit and buyer B authorises S$4 for one unit. Use `4242 4242 4242 4242` in Stripe test mode, with a future expiry and any CVC. The product page moves from S$5 at 998 simulated units to S$4 when it reaches 1,000.
5. **Close and settle.** Enable early close in the platform screen and close for rehearsal. The platform captures S$4 from each test hold, releasing the unused S$1 for buyer A. Check the Stripe Dashboard in test mode. With a connected partner, each participant charge funds a separate partner transfer. The platform view distinguishes those two payments from the 998 synthetic units.
6. **Collect.** Check Activity → Orders in both buyer sessions and open each order detail for the final charge and chosen collection point. In the platform view, see the simulated consolidated procurement and participant totals grouped by pickup location. Mark collection complete when ready.

Use a new product variant or a fresh demo database for another run. Discover contains published campaigns only. Product research pages remain available by direct link for comparisons and cannot take payment. The original coffee clearing demonstration remains at its own route.

## Campaign and payment contracts

| Workstream | Entry points | State and data |
| --- | --- | --- |
| Discovery and intake | `/campaign`, `/start`, `GET/POST /api/hosted` | Product URL or manual identity, unique product/variant submissions, passive subscriptions |
| Platform operations | `/platform`, `GET/PATCH /api/platform/hosted` | Approval, sourcing, supplier quote, ordered price tiers, quote expiry, capacity, and closing deadline |
| Conditional checkout | `/item/[slug]`, `/checkout/[slug]`, `POST /api/demo/orders` | One pending or held commitment per buyer session and campaign, quantity, price cap, collection point, manual-capture PaymentIntent |
| Clearing and execution | `lib/clearing.ts`, `lib/hosted-purchases.ts`, `/api/hosted/close-due` | Confirmed unexpired holds only, independently tested MOQs, immutable final price, capture, release, refund on shortfall, transfers from participant charges |
| Payment synchronisation | `/api/webhooks`, `/api/demo/orders/[id]/confirm` | Verified Stripe events and direct PaymentIntent polling, forward-only local transitions |
| Activity and collection | `/activity`, `/orders/[id]`, `/profile` | Activation updates, commitment outcomes, buyer-specific final orders, regional pickup, completion |

Submission moves from pending review to rejected or gathering interest. Approval does not activate payments. Published campaigns progress from gathering interest through sourcing, active purchasing, clearing, execution, procurement, and fulfilment. Payment recovery retries a persisted clearing decision. Cancellation releases outstanding holds and refunds captured payments if procurement cannot proceed. A completed campaign keeps its order and collection records.

Prices use integer SGD cents. Passive subscribers never count towards MOQ. The clearing engine counts eligible units at every quoted price and selects the lowest achievable tier within supplier capacity. The platform verifies Stripe's card-authorisation expiry and amount before including a hold. Campaign execution freezes purchasing, then verifies current hold status again. An execution lease and Stripe idempotency keys prevent parallel or retried work from double-charging. Procurement and transfers are gated on successfully captured units meeting the chosen tier.

## Demo boundaries and verification

- Background demand, supplier quotes, wholesale procurement, retail references and physical collection are demo data. Product prefill matches known catalog URLs and falls back to manual entry.
- Activation updates appear in Activity. Profile saves contact details, an optional Singapore address, a preferred pickup point and recent confirmed orders. Checkout can choose among fixed Paya Lebar, Jurong East and Woodlands demo points. The account address is not a delivery destination. The prototype uses browser-local buyer identity and a private platform access code.
- Run `npm test` for the clearing engine, `npm run test:demo` for the mock walkthrough, `npm run test:late-hold` for a stubbed Stripe close with a missing buyer callback, `npm run test:webhooks` for signed payment-event handling, `npm run lint` for lint, and `npm run build` for the production build. The route-level checks use isolated databases.
- With test keys and an already onboarded connected account, set `STRIPE_TEST_PARTNER_ACCOUNT_ID` and run `npm run test:stripe`. It uses a disposable local database and real Stripe test-mode authorizations to verify partial capture, independent tier clearing, a valid hold whose browser callback is lost, per-charge Connect transfers, buyer receipts, and release when an MOQ is missed. It refuses mock and live keys. The printed Stripe IDs remain available in the test Dashboard for inspection. This script checks the API path; also complete the interactive browser Payment Element walkthrough above.
- Stripe references are [manual capture and authorisation expiry](https://docs.stripe.com/payments/place-a-hold-on-a-payment-method) and [Connect separate charges and transfers](https://docs.stripe.com/connect/separate-charges-and-transfers).
