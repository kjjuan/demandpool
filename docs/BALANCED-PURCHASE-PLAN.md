# Balanced purchase design

## Evaluation

| Reference | Useful pattern | Applied here |
| --- | --- | --- |
| [Baymard product pricing research](https://baymard.com/research-articles/product-page-price-discounts) | The price and discount belong in the buy area, where they are easy to compare. | Put the group price, retail reference, MOQ progress and action beside the product image. |
| [Groupon deal guidance](https://www.groupon.com/faq/getting-started-with-groupon/buying-groupons) | The deal page gives the buyer the offer, time limit and location; detailed terms sit further down. | Show the close time and Singapore pickup cue near the action; keep source and demo terms in a short disclosure. |
| [Shopify direct checkout](https://help.shopify.com/en/manual/online-store/dynamic-checkout/dynamic-checkout?section=iPhone) | A clear action takes a single product straight to checkout. | Keep one dominant Join group action and a short two-step checkout. |
| [Baymard mobile product content research](https://baymard.com/research-articles/avoid-using-subpages) | Supporting information can be collapsed on the same page, but must remain discoverable. | Keep the complete MOQ prices visible in a compact section and place only provenance and operational detail in a disclosure. |

## Current design issues

1. Desktop shows a product image on the left and a detached price button on the right. The name, retail comparison, progress and pickup sit much farther below.
2. Mobile puts the title and important price progress after a large image, while a fixed bar carries a different summary of the price.
3. Checkout is efficient but looks like a plain form. It does not visually connect the item, pickup and card hold.

## Implementation plan

1. Rebuild the active campaign as one balanced product-and-purchase area: image on one side, title, price comparison, progress, MOQ tiers, pickup and action on the other. Keep the same data and price-clearing rules.
2. Make the mobile flow read top to bottom: product, offer, short MOQ progress, pickup, then action. Keep the action visible near the bottom without covering content.
3. Give checkout a compact product summary, explicit two-step state, well-spaced fields and a concise hold amount. Preserve saved contact, saved pickup, and the editable maximum.
4. Check active, forming, pending and joined states on desktop, 390 px and 320 px; verify price tiers, pickup change and no horizontal overflow. Run build, lint and demo flow checks.

## Acceptance

- A buyer can identify the product, group price, retail reference, next MOQ threshold, close time, pickup model and primary action without hunting across separate panels.
- The full MOQ schedule remains visible and understandable; only secondary source and demo notes are collapsed.
- Checkout makes the chosen point and maximum card hold clear before the payment step, with no new mandatory fields.
- No copy promises a guaranteed saving, an immediate charge, or actual collection in the local demo.
