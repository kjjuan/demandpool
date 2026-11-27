import Image from "next/image";
import Link from "next/link";
import SiteHeader from "@/app/components/SiteHeader";
import { campaigns, sgd } from "@/lib/campaign-catalog";
import styles from "./campaign.module.css";

export default function CampaignPage() {
  const featured = campaigns.find((campaign) => campaign.slug === "dyson-genuine-roller-head")!;
  const otherCampaigns = campaigns.filter((campaign) => campaign.slug !== featured.slug);
  return <div className={styles.page}>
    <SiteHeader />
    <main className={styles.main}>
      <section className={styles.hero} aria-labelledby="campaign-title">
        <div>
          <span className={styles.eyebrow}>THE COLLECTIVE / OPPORTUNITIES</span>
          <h1 id="campaign-title">Popular wholesale<br />campaigns<span>.</span></h1>
        </div>
        <p>Explore product ideas, compare the actual listings, and join a test group when the match and order size make sense.</p>
      </section>

      <section className={styles.directory} aria-labelledby="directory-title">
        <Link href={`/item/${featured.slug}`} className={styles.featured} aria-label="Explore the genuine Dyson and compatible head comparison">
          <div className={styles.featuredPhoto}><Image src="/images/products/dyson-compatible-cleaner-head-v2.webp" alt="Compatible replacement cleaner head shown for comparison" fill sizes="(max-width: 800px) 100vw, 450px" /><span className={styles.photoLabel}>Compatible head pictured</span></div>
          <div className={styles.featuredCopy}><span className={styles.eyebrow}>KEY COMPARISON / GENUINE VS COMPATIBLE</span><h2>Dyson head or compatible replacement?</h2><p>The official Dyson part is a different product from the wholesale replacement. Review the source listings and fit notes before deciding which group to join.</p><div><span>Genuine Dyson listing <strong>{sgd(featured.retailCents)}</strong></span><span>Compatible wholesale · 3,000+ units <strong>from {sgd(featured.highTierCents)}</strong></span></div><strong className={styles.featuredLink}>Explore the comparison</strong></div>
        </Link>
        <div className={styles.sectionHead}>
          <div><span className={styles.eyebrow}>DISCOVER</span><h2 id="directory-title">Explore campaigns</h2></div>
          <span className={styles.count}>08 opportunities</span>
        </div>
        <div className={styles.grid}>
          {otherCampaigns.map((campaign) => <Link key={campaign.slug} href={`/item/${campaign.slug}`} className={styles.card} aria-label={`View ${campaign.name} campaign`}>
            {campaign.imageSrc && <div className={styles.cardImage}><Image src={campaign.imageSrc} alt={campaign.imageAlt ?? campaign.name} fill sizes="(max-width: 650px) 100vw, (max-width: 900px) 50vw, 33vw" /></div>}
            <div className={styles.cardTop}><span className={styles.category}>{campaign.category}</span><span className={styles.match}>{campaign.matchLabel}</span></div>
            <h3>{campaign.name}</h3>
            <div className={styles.priceRows}>
              <div><span>{campaign.retailSourceLabel ?? "Lazada"} retail</span><strong>{sgd(campaign.retailCents)}</strong></div>
              <div><span>Wholesale quotes</span><strong>{sgd(campaign.lowTierCents)} → {sgd(campaign.highTierCents)}</strong></div>
            </div>
            <div className={styles.cardBottom}><span>{campaign.salesLabel ?? `${campaign.sold30Days} sold in 30 days*`}</span><strong>Explore campaign</strong></div>
          </Link>)}
        </div>
        <p className={styles.footnote}>*Sales figures and most prices are from the supplied research snapshot; wholesale prices depend on order size and exclude shipping, tax and fees. The official Dyson listing was checked on 28 Nov 2026. Open an item to review its sources and match notes.</p>
      </section>
    </main>
  </div>;
}
