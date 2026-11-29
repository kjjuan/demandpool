# DemandPool experience map

## The promise

Anyone can propose a product. Others can follow it without paying. The platform approves the product, sources a supplier offer, and opens purchasing. A buyer then sets a maximum price and authorises a card hold. If group demand unlocks a lower tier, every eligible buyer pays that same lower final price.

The consumer sees one product page throughout this journey. Its action changes with campaign state.

## Paths and transitions

```mermaid
flowchart LR
  Home[Home: featured campaigns] --> Discover[Discover: search and filter campaigns]
  Home --> Create[Create: product and contact]
  Discover -->|No match| Create
  Discover -->|Open campaign| Product[Adaptive product page]
  Create -->|Submit| Activity[Activity: Created]
  Platform[Platform: approve or reject] -->|Approve| Product
  Product -->|Gathering interest| Follow[I'm interested]
  Follow --> Activity
  Platform -->|Source and activate| Product
  Product -->|Active| Checkout[Quantity, maximum price, collection, card hold]
  Checkout --> Activity
  Platform -->|Close at deadline| Outcome[Clear, capture or release, settle]
  Outcome --> Activity
  Activity -->|Confirmed purchase| Order[Order detail: price and Singapore collection]
```

A creator is an ordinary buyer. Approval automatically subscribes the creator. Passive subscribers never contribute to the purchasing MOQ. Discover contains published campaigns only. Research pages are direct-link references, not marketplace groups, and cannot charge a buyer.

## Page responsibilities

| Route | Main job | Primary action |
| --- | --- | --- |
| `/` | Explain group buying and feature platform and member campaigns | Explore groups or start one |
| `/campaign` | Search and filter published campaigns by stage or host | Open a campaign; create on no results |
| `/start` | Confirm product name, variant and contact in one short form | Submit for review |
| `/item/hosted-[id]` | Adapt product information, progress and action to state | Follow, join purchase, or view Activity |
| `/checkout/hosted-[id]` | Choose quantity, maximum price and Singapore collection point | Authorise the maximum card hold |
| `/activity` | See updates, next actions, followed groups, created campaigns and orders | Open the relevant campaign or order |
| `/orders/[id]` | Confirm the final charge and demo collection point for this buyer | Return to the group buy |
| `/profile` | Maintain browser-local contact, Singapore address and pickup preference; see previous orders | Save profile or open an order |
| `/platform` | Review, source, activate, close and inspect settlement | Next allowed campaign action |

The original coffee clearing demo and research comparison pages remain available by direct link. The marketplace shows approved campaigns at their real stage; demo campaign fixtures are labelled.

## Campaign state and action

| State | Consumer sees | Platform can do |
| --- | --- | --- |
| Pending review | In review in Activity | Approve or reject with reason |
| Gathering interest | Subscriber count, follow and share | Start sourcing or cancel |
| Sourcing | Product and progress, follow and share | Configure supplier quote and activate |
| Active | Achievable price, next tier, deadline, join | Monitor held units, close at deadline or cancel and release holds |
| Clearing / executing / recovery | Payment finalisation | Retry safe execution |
| Procurement / fulfilling | Final price and demo collection | Inspect transfers, mark complete |
| Completed / cancelled | Final outcome and Activity | Read history |

A simulated background commitment is labelled as such. A card hold creates a real payment-backed commitment only after Stripe reports it capturable, or after mock confirmation in local rehearsal. The platform freezes the price at closing, captures or cancels each hold, checks captured quantity, and starts settlement only when the supplier MOQ still holds.

## Responsive design

- Phone at 320–430 px: one column, visible four-item navigation, full-width controls, no horizontal scroll. Price, pickup and the next action stay together.
- Desktop at 1024–1440 px: product and checkout summaries sit beside the main content. Forms stay at a readable width, while discovery uses a card grid.
- Empty, pending, active, payment recovery and completed states use the same layout and typography rather than separate consumer dashboards.

## Design history

`design/prototype/` contains the earlier link-first and marketplace-first explorations. The implemented navigation adds search and an Activity view to serve the complete lifecycle. The legacy static concepts are historical references, not the current flow specification.

The visual system uses Inter and Fraunces, an off-white background, deep green actions and restrained status colours. These choices keep the product and its next action legible on phone and desktop.
