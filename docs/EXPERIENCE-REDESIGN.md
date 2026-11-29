# Campaign marketplace redesign

## Why the old flow failed

The old home and Discover pages mixed product research cards with published campaigns. A visitor could not tell which group could be joined, who started it, or what stage it had reached. Activity split the same journey into four empty lists. Profile offered no useful collection settings.

## Patterns used

- Kickstarter Discover puts active opportunities first; its Following feed brings backed and followed projects and updates together. Sources: https://start.kickstarter.com/kickstarter-release-notes/smarter-search-discovery and https://www.kickstarter.com/blog/new-feature-following
- Shop makes orders and their current state a dedicated, easy-to-find destination. Source: https://help.shop.app/en/shop/managing-orders
- Etsy separates saved items from purchases and shows order status where a buyer expects it. Sources: https://help.etsy.com/hc/en-us/articles/115015439627-How-to-Keep-Track-of-Items-and-Shops-You-Love?segment=shopping and https://help.etsy.com/hc/en-us/articles/115015521948-What-s-the-Status-of-My-Order?segment=shopping
- Airbnb keeps trips apart from personal settings, while saving a preference is a lightweight profile task. Sources: https://www.airbnb.com/help/article/3893 and https://www.airbnb.com/help/article/1236

## Chosen model

1. **Discover** shows published campaigns only. Each card identifies the host, campaign stage, meaningful progress, and a single next action. Search and stage filters apply to campaigns, not research ideas. An empty search offers creation from a product link.
2. **Create** takes a retail link, product details and contact information. Platform review publishes the campaign and subscribes its creator. Research product pages remain accessible as reference material, but never masquerade as live groups.
3. **Activity** defaults to an overview: updates, actions to finish, followed groups, groups created and purchases. Filters remain available for long lists.
4. **Profile** shows the identity used for this browser's demo account, an optional Singapore address, a preferred collection point, and recent orders. The preference prefills checkout; the final choice is saved per order. The address is not used for delivery.
5. **Platform** retains review, sourcing, supplier quote and settlement controls. The public marketplace includes idempotent sample campaigns across active, sourcing and interest stages, with a visible demo label. Sample hosts do not count toward interest or purchasing.

## Visual direction and review

Iteration 1 used the existing pale green, text-only cards; stage, host and product were visually equal. Iteration 2 uses a warm editorial surface, large product imagery, strong stage labels, a featured campaign and compact utility panels. On desktop, cards form a three-column marketplace. On phones, the same information becomes one column with persistent primary navigation. Meaningful status and action stay in the visible card body.

## Demo limits

Campaigns seeded by the app are examples, clearly marked Demo. The buyer account is identified by this browser, not production sign-in. Collection locations are illustrative, Singapore only. Real payments require Stripe test configuration.
