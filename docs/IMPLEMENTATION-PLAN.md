# DemandPool implementation plan and contracts

This document maps the hackathon objective to the modular Next.js application. Work is kept in one Next.js service with PostgreSQL or PGlite and isolated domain functions in `lib/`.

## Workstreams

| Workstream | Current implementation | Verification and remaining gate |
| --- | --- | --- |
| Product intake | URL normalisation, manual fallback, variant and canonical key, duplicate redirect | `npm run test:demo` verifies duplicate URL and manual submission. Unknown URLs need manual product details. |
| Campaign lifecycle | Separate approval, gathering, sourcing, activation and execution states, including active cancellation that releases holds | Smoke test exercises transitions. Admin access uses a private demo code. |
| Passive demand | Unique subscriber rows; creator subscribed on approval | Smoke test verifies subscriber count without a price change. Activity lists subscriptions. |
| Supplier quote | Admin enters supplier, stock, retail reference, ordered MOQ tiers, quote expiry and deadline | Quote validation and activation run in the smoke test. Quotes are seeded/simulated, not external supplier agreements. |
| Conditional purchase | Quantity, maximum price and collection point; one active commitment per browser session and campaign; row-locked admission within supplier stock; persistent unique Stripe request key per commitment | Smoke test confirms mock holds, price changes and stock limits. Real card confirmation requires Stripe test keys. |
| Clearing and execution | Pure integer-cent clearing, freeze, revalidate, partial capture/cancel, shortfall refund, idempotent retry | `npm test` covers price thresholds; `npm run test:demo` covers the S$5 to S$4 rehearsal and expiry. Stripe test-mode capture remains an external verification gate. |
| Connect settlement | Test connected-account onboarding, readiness check, separate transfers from captured participant charges, and operator payment totals | Mock transfers and participant-only totals verified in smoke test. Signed webhook delivery is checked separately. A connected Stripe test account is needed for live proof. |
| Collection and activity | Three illustrative Singapore collection points, saved pickup preference, buyer-specific order details, order summaries grouped by point, Activity overview and filters, in-app approval and activation updates | Mock walkthrough verifies final order, access by the correct buyer, grouping and unread/read updates. Physical collection is simulated. |
| Presentation | Responsive Discover, Create, adaptive campaign, checkout, Activity, Profile and Platform | Build and lint pass; browser checks cover 320 px and desktop. |

## API contracts

- `GET /api/hosted?productUrl=` normalises an HTTPS retailer URL and pre-fills a known catalog title when possible.
- `POST /api/hosted` creates a request or records a unique passive subscription. An existing published product/variant returns its public URL.
- `GET /api/hosted?campaignId=&sessionId=` returns public phase, subscriber count, eligible tier progress and this browser's subscription/commitment.
- `GET /api/hosted?sessionId=` returns this browser's created campaigns, subscriptions and commitments for Activity.
- `GET/POST /api/hosted/notifications` lists account updates and marks them read; the navigation shows when new updates arrive.
- `GET /api/hosted/orders/[id]?sessionId=` returns only that buyer's confirmed order, final charge and collection point.
- `GET/PATCH /api/platform/hosted` requires `x-demo-admin-key` and handles review, sourcing, activation, closing and fulfilment.
- `POST /api/demo/orders` only accepts an active hosted campaign. It creates a manual-capture maximum-price hold; research ideas and unactivated campaigns cannot use checkout.
- `POST /api/demo/orders/[id]/confirm` synchronises the participant's hold after mock or Stripe confirmation.
- `POST /api/hosted/close-due` is the authenticated worker tick. It closes one due or retryable campaign at a time.

## State and monetary invariants

1. Approval does not open checkout. Subscription rows never count towards MOQ.
2. Eligible units at tier price `p` are valid held units whose maximum unit price is at least `p`. Each tier is evaluated independently; the cheapest achievable tier is selected.
3. The authorisation amount is `quantity × maximum unit price`; the final capture is `quantity × frozen clearing price` and cannot exceed the hold.
4. A campaign freezes at its deadline before final revalidation. Closing checks Stripe directly for a hold made before the freeze, even if its browser callback or webhook arrives late; an unfinished checkout does not count. An execution lease and Stripe idempotency keys make retries safe.
5. Procurement and partner transfers wait until successfully captured quantity still reaches the chosen MOQ. Shortfalls issue refunds before cancellation.
6. Simulated background commitments affect the price demonstration but never create Stripe PaymentIntents or partner transfers. Platform totals show participant transactions separately.
7. Pending reservations and valid held commitments cannot exceed the supplier's quoted stock, including the simulated units in a rehearsal.
8. An unfinished checkout older than 15 minutes is reconciled against Stripe before its stock reservation is released; a valid authorised hold is kept.
9. Every captured amount is checked against the frozen uniform price before procurement. A mismatch is refunded, and the remaining captured quantity must still meet the supplier MOQ. Operator totals separate gross captured, refunded and retained amounts.
10. Hosted capture webhooks and the final procurement decision lock the same campaign row, so a late capture is reconciled or refunded before it can alter the settled order count.

## Demo assumptions and unresolved verification

Browser-local UUIDs identify buyers; this is not production authentication. Product matching is a canonical URL and variant heuristic. Unknown links use manual confirmation. Retail references, quotes, background demand, procurement and collection are labelled as demo data. Collection points are illustrative addresses in Singapore, with no physical pickup arranged.

The current local environment has a private platform demo code but no Stripe test keys. Mock mode proves the application workflow and deterministic clearing. To prove real Stripe partial capture, cancellation and Connect transfers, configure a Singapore Stripe test platform and connected partner, then run `npm run test:stripe` with `STRIPE_TEST_PARTNER_ACCOUNT_ID`. This isolated rehearsal checks Stripe objects and the application's route handlers. Then run the README browser walkthrough with two independent sessions and webhook forwarding to verify the Payment Element and event delivery. Never use live keys for this demo.
