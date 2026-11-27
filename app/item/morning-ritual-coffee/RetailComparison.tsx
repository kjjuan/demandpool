import type { CampaignItem } from "@/lib/campaign-display";
import styles from "./comparison.module.css";

const money = (cents: number) =>
  "$" + (cents / 100).toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function RetailComparison({ groupPriceCents, item }: { groupPriceCents: number; item: CampaignItem }) {
  const best = item.retailOffers.length
    ? item.retailOffers.reduce((lowest, offer) => offer.discountedCents < lowest.discountedCents ? offer : lowest)
    : null;
  const savings = best ? Math.max(0, best.discountedCents - groupPriceCents) : 0;

  return <section className={styles.card} aria-labelledby="compare-heading">
    <header className={styles.heading}>
      <span>PRICE COMPARISON · {item.sizeLabel.toUpperCase()}</span>
      <h2 id="compare-heading">Group price vs retail</h2>
      <p>See what the group pays next to the lowest discounted online price.</p>
    </header>

    <div className={styles.compareGrid}>
      <div className={styles.groupPanel}>
        <span className={styles.panelLabel}>NON-RETAIL · GROUP BUY</span>
        <div className={styles.mainPrice}><span>Current group price</span><strong>{money(groupPriceCents)}</strong><small>per {item.unitLabel}</small></div>
        <p>The group unlocks a lower price as more people join.</p>
        {best && <div className={styles.savings}>{savings > 0 ? <><strong>{money(savings)}</strong><span>less than the best retail deal</span></> : <span>At the best retail price</span>}</div>}
      </div>

      <div className={styles.retailPanel}>
        <span className={styles.panelLabel}>RETAIL · ONLINE STORES</span>
        <div className={styles.mainPrice}><span>Lowest discounted price</span><strong>{best ? money(best.discountedCents) : "—"}</strong><small>{best ? `from ${best.marketplace}` : "No retail offer linked yet"}</small></div>
        <div className={styles.offers}>{item.retailOffers.map((offer) => <a key={offer.marketplace} className={styles.offer} href={offer.href} target="_blank" rel="noopener noreferrer" aria-label={`Browse ${offer.marketplace} for ${item.name}, demo price ${money(offer.discountedCents)}`}>
          <span className={styles.storeIcon} aria-hidden="true">{offer.marketplace[0]}</span>
          <span className={styles.storeName}><strong>{offer.marketplace}</strong><small>Browse this item</small></span>
          <span className={styles.offerPrices}><s>{money(offer.originalCents)}</s><strong>{money(offer.discountedCents)}</strong></span>
          <span className={styles.arrow} aria-hidden="true">↗</span>
        </a>)}{!best && <p className={styles.emptyOffers}>Retail listings will appear here when added to this campaign.</p>}</div>
      </div>
    </div>
    {best && <p className={styles.disclosure}>Demo retail prices. Links open marketplace searches, not verified product listings.</p>}
  </section>;
}
