# Goal: a fast Singapore group-buy journey

Build a demo in which an ordinary Singapore buyer can discover an existing campaign, see the group price, join with a card authorisation, and later find the payment and pickup outcome in their account. A buyer can also start and follow a campaign. The platform reviews requests, sources offers, closes groups, settles eligible payments, and allocates orders to fixed collection points.

The supplied mobile coffee design is a reference for the active campaign: product image, retail versus group price, MOQ price tiers, progress, deadline, and one clear join action. The buyer sees the next price milestone and compact MOQ ladder near the purchase action. This demo authorises a **maximum** first and captures the **final clearing price** when the group closes. If no tier clears, the authorisation is released. No screen should imply an immediate charge or a guaranteed saving. The current design iteration is specified in [Balanced purchase design](BALANCED-PURCHASE-PLAN.md).

## Design principles for this iteration

- Keep product, starting group price, MOQ price steps, close time and **Join group** together in the buy area. Keep only source and demo details in a disclosure.
- Prefill contact and pickup from the account. Show the selected Singapore pickup point as one row; expand the three choices only when the buyer selects **Change**.
- Keep the maximum hold amount visible before confirmation. Use short action labels: **Join group**, **Continue**, and **Confirm card hold**. One sentence explains that a failed group releases the hold.
- Keep previous orders and payment states in Activity and Profile, away from the purchase decision.
- Use the accelerated checkout pattern in [Shop Pay](https://help.shopify.com/en/manual/payments/shop-pay) and [Stripe Link](https://support.stripe.com/questions/link-faq): saved details reduce re-entry. Use [Shopify's direct checkout pattern](https://help.shopify.com/en/manual/payments/accelerated-checkouts/) as the cue for the product-to-checkout action. These are design references, not integrated payment methods.

## Buyer flow

```mermaid
flowchart LR
  Discover[Discover published groups] --> Detail[Campaign detail]
  Detail -->|Gathering or sourcing| Follow[Follow without payment]
  Detail -->|Offer open| Checkout[Join: confirm saved details and pickup]
  Checkout --> Authorise[Card authorisation or labelled demo hold]
  Authorise --> Activity[Activity: commitment and updates]
  Activity -->|Group clears| Order[Order: final charge and pickup]
  Activity -->|Group fails| Released[Released hold or refund]
  Detail -->|Have another product| Create[Submit link for review]
  Create --> Activity
```

## System ownership and data

| Concern | Source of truth | Buyer surface |
| --- | --- | --- |
| Campaign identity, host and phase | `hosted_campaigns` | Discover and detail |
| Quote, MOQ tiers, capacity and deadline | Platform-approved campaign quote | Starting price, next milestone and compact tier prices in the buy area |
| Eligible demand | Confirmed, unexpired card holds; demo background units are labelled | Compact progress |
| Maximum willingness to pay | `commitments.max_cents`, per unit | Checkout and Activity |
| Final price and charge | Frozen clearing result and captured commitment | Order receipt |
| User identity and Singapore address | `demo_accounts`, keyed by the browser's demo session | Profile; contact prefill at checkout |
| Distribution choice | `commitments.pickup_id`, fixed when the hold is created | Checkout, order receipt, platform pickup totals |

## Singapore account and distribution rules

- Profile saves name, email, optional Singapore street address, optional unit and a six-digit Singapore postal code, plus a preferred collection point. Address is an account reference, **not a delivery destination**. The pickup choice determines distribution.
- The available points are fixed Paya Lebar, Jurong East and Woodlands demo locations. Checkout shows the selected point and address before authorisation. A buyer can open the chooser for another point; past orders retain their original choice.
- The platform aggregates captured units by collection point only after the group clears. Collection time is announced after closing; this demo does not arrange physical pickup.
- Payment uses Stripe card manual capture in test mode when keys are present. Without keys, the local demo uses a visibly simulated hold. Both paths share the same state and order surfaces.

## Done when

1. A published, active campaign shows the group price, next MOQ milestone, complete compact price schedule, deadline, Singapore pickup cue, and one clear join action in one buy area. A forming campaign offers following without payment.
2. Checkout prefills contact and preferred pickup, shows the maximum card hold and possible final outcome in one sentence, expands the pickup list on request, and preserves the selection on the commitment.
3. Profile saves and reloads Singapore address and pickup preference. Checkout prefills the preference without replacing a pending order's choice.
4. Activity distinguishes followed, created, pending, held, captured, cancelled and refunded states. Profile exposes previous orders, and each receipt shows the charged amount and selected point.
5. Platform settlement groups confirmed units by pickup point. The mock walkthrough and responsive 320 px and desktop views pass review. Live Stripe verification remains a separate environment gate.
