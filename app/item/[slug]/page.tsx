import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import SiteHeader from "@/app/components/SiteHeader";
import { campaigns, getCampaign, sgd } from "@/lib/campaign-catalog";
import ItemActions from "./ItemActions";
import styles from "./item.module.css";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return campaigns.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const campaign = getCampaign((await params).slug);
  return { title: campaign ? `${campaign.name} | The Collective` : "Campaign not found" };
}

export default async function ItemPage({ params }: Props) {
  const campaign = getCampaign((await params).slug);
  if (!campaign) notFound();
  const firstTierAboveRetail = campaign.lowTierCents >= campaign.retailCents;
  const canJoin = !campaign.isReferenceOnly && !firstTierAboveRetail;
  const priceGap = campaign.retailCents - campaign.lowTierCents;

  return <div className={styles.page}>
    <SiteHeader item />
    <main className={styles.main}>
      <section className={styles.intro} aria-labelledby="item-title">
        <div className={styles.introMedia}>{campaign.imageSrc ? <Image src={campaign.imageSrc} alt={campaign.imageAlt ?? campaign.name} fill priority sizes="(max-width: 600px) 100vw, 520px" /> : <div className={styles.mediaFallback}><span>OFFICIAL REFERENCE</span><strong>Dyson<br />soft roller<br />cleaner head</strong><small>See the official listing for product photography.</small></div>}</div>
        <div className={styles.metaLine}><span>{campaign.category.toUpperCase()} · {campaign.isReferenceOnly ? "COMPARISON" : "GROUP PURCHASE"}</span><span>{campaign.salesLabel ?? `${campaign.sold30Days} sold*`}</span></div>
        <h1 id="item-title">{campaign.name}</h1>
        <p className={styles.subtitle}>{campaign.isReferenceOnly ? "The genuine part and compatible replacement are different products." : "Compare the retail listing with a wholesale group quote."}</p>
        <div className={styles.priceLine}>
          <strong>{sgd(campaign.isReferenceOnly ? campaign.retailCents : campaign.lowTierCents)}</strong>
          {!campaign.isReferenceOnly && <><span className={styles.retailCompare}>Retail {sgd(campaign.retailCents)}</span><span className={styles.priceBadge}>{priceGap > 0 ? `${Math.round(priceGap / campaign.retailCents * 100)}% price gap` : "Above retail"}</span></>}
          {campaign.isReferenceOnly && <span className={styles.priceBadge}>Official retail</span>}
        </div>
        <p className={styles.priceCaption}>{campaign.isReferenceOnly ? "Dyson Singapore listed price" : "Indicative first wholesale tier · shipping and tax excluded"}</p>
      </section>

      <section className={styles.comparison} aria-labelledby="comparison-title">
        <div className={styles.cardHeading}><span>PRICE CHECK</span><h2 id="comparison-title">Retail vs wholesale</h2><p>{campaign.isReferenceOnly ? "A genuine part beside a compatible replacement." : "Two linked listings, shown side by side."}</p></div>
        <div className={styles.offer}>
          <div className={styles.offerType}><span className={styles.offerIcon}>R</span><div><strong>{campaign.retailSourceLabel ?? "Lazada Singapore"}</strong><span>{campaign.retailListingTitle ?? campaign.name}</span></div></div>
          <div className={styles.offerEnd}><strong>{sgd(campaign.retailCents)}</strong><a href={campaign.retailUrl} target="_blank" rel="noopener noreferrer" aria-label={`View ${campaign.retailSourceLabel ?? "Lazada"} retail listing`}>View listing ↗</a></div>
        </div>
        <div className={styles.offer}>
          <div className={styles.offerType}><span className={styles.offerIcon}>W</span><div><strong>Wholesale source</strong><span>Alibaba · volume price</span></div></div>
          <div className={styles.offerEnd}><strong>{sgd(campaign.lowTierCents)}</strong><a href={campaign.wholesaleUrl} target="_blank" rel="noopener noreferrer">View source ↗</a></div>
        </div>
        {!campaign.isReferenceOnly && priceGap > 0 && <p className={styles.gapLine}>{sgd(priceGap)} below the retail listing at the first quoted tier</p>}
        <div className={styles.matchNote}><strong>{campaign.matchLabel}</strong><p>{campaign.matchNote}</p></div>
        {campaign.retailPriceNote && <div className={styles.matchNote}><strong>Price update</strong><p>{campaign.retailPriceNote}</p></div>}
      </section>

      <section className={styles.group} aria-labelledby="tiers-title">
        <div className={styles.groupHeading}><h2 id="tiers-title">{campaign.isReferenceOnly ? "Compatible wholesale tiers" : "Buy together, save more"}</h2><span>{campaign.isReferenceOnly ? "REFERENCE" : "VOLUME PRICING"}</span></div>
        <p className={styles.groupLead}>The quote changes with order size. Each price below is indicative.</p>
        <div className={styles.tableHeading}><span>GROUP SIZE</span><span>PRICE / {campaign.unitNote ? "10" : "ITEM"}</span></div>
        <div className={styles.tiers}>{campaign.tiers.map((tier, index) => <div className={`${styles.tier} ${index === 0 ? styles.currentTier : ""}`} key={tier.quantity + tier.usd}><div><strong>{tier.quantity}</strong><small>{index === 0 ? "First quoted tier" : "Volume tier"}</small></div><div><strong>{tier.sgdCents ? sgd(tier.sgdCents) : `US${tier.usd}`}</strong><small>{tier.sgdCents ? `US${tier.usd}${tier.sgdUnit ? ` · ${tier.sgdUnit}` : ""}` : "USD quote"}</small></div></div>)}</div>
        {campaign.unitNote && <p className={styles.unitNote}>{campaign.unitNote}</p>}
        {firstTierAboveRetail && <p className={styles.warning}>The first wholesale tier costs more than retail. A better quote needs a larger group.</p>}
        <p className={styles.moq}>Quotes exclude shipping, tax and fees. Check both listings before buying.</p>
      </section>

      <ItemActions campaign={campaign} canJoin={canJoin} />
      <p className={styles.disclaimer}>*Sales and most prices come from the supplied research snapshot. This is a test group checkout with no fulfillment.</p>
      <Link href="/campaign" className={styles.returnLink}>← Explore all campaigns</Link>
    </main>
  </div>;
}
