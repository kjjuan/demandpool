import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import SiteHeader from "@/app/components/SiteHeader";
import { campaigns, getCampaign, sgd } from "@/lib/campaign-catalog";
import { acceptingHolds, getHosted, knownProduct, quoteProgress } from "@/lib/hosted";
import { PICKUP } from "@/lib/pickup";
import { MOCK } from "@/lib/payments";
import ItemActions from "./ItemActions";
import HostedBuy from "./HostedBuy";
import HostedShare from "./HostedShare";
import styles from "./item.module.css";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() { return campaigns.map(({ slug }) => ({ slug })); }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = (await params).slug;
  const campaign = getCampaign(slug);
  if (campaign) return { title: `${campaign.name} | The Collective` };
  if (/^hosted-\d+$/.test(slug)) {
    const hosted = await getHosted(Number(slug.slice(7)));
    return { title: hosted?.status === "PUBLISHED" ? `${hosted.title} | The Collective` : "Campaign not found" };
  }
  return { title: "Campaign not found" };
}

export default async function ItemPage({ params }: Props) {
  const slug = (await params).slug;
  if (/^hosted-\d+$/.test(slug)) {
    const hosted = await getHosted(Number(slug.slice(7)));
    if (!hosted || hosted.status !== "PUBLISHED") notFound();
    if (hosted.phase) {
      const catalog = knownProduct(hosted.source_url);
      return <HostedBuy id={hosted.id} title={hosted.title} variant={hosted.variant} description={hosted.note}
        hostName={hosted.name} hostKind={hosted.creator_kind} demo={hosted.demo_seeded}
        source={hosted.source_url} image={catalog?.imageSrc} accepting={acceptingHolds(hosted)} phase={hosted.phase} subscribers={hosted.subscribers}
        paymentMode={MOCK ? "simulation" : "stripe-test"}
        progress={await quoteProgress(hosted)} deadline={hosted.deadline ? Number(hosted.deadline) : null}
        retailCents={hosted.quote?.retailCents ?? 0} observedAt={hosted.quote?.recordedAt ?? null}
        simulated={hosted.quote?.seedDemo ?? false} finalCents={hosted.final_cents} finalUnits={hosted.final_units} />;
    }
    const sourceUrl = new URL(hosted.source_url);
    const sourceLabel = `${sourceUrl.hostname.replace(/^www\./, "")}${sourceUrl.pathname === "/" ? "" : sourceUrl.pathname}`;
    const joined = hosted.buyers ?? 0;
    const target = hosted.target_buyers ?? 1;
    return <div className={styles.page}><SiteHeader /><main className={styles.main}>
      <Link href="/campaign" className={styles.back}>← All group buys</Link>
      <div className={styles.layout}><div className={styles.primary}>
        <span className={styles.eyebrow}>COMMUNITY GROUP BUY</span><h1>{hosted.title}</h1>
        <div className={styles.price}><strong>{sgd(hosted.price_cents ?? 0)}</strong><span>per item · indicative group price</span></div>
        <div className={styles.progress}><div><strong>{joined} {joined === 1 ? "buyer" : "buyers"} joined</strong><span>{target} buyer target</span></div><div className={styles.meter}><span style={{ width: `${Math.min(100, joined / target * 100)}%` }} /></div></div>
        <section className={styles.source}><h2>Product link</h2><p>Check the original listing before you join.</p><a href={hosted.source_url} target="_blank" rel="noopener noreferrer">{sourceLabel} ↗</a></section>
      </div><aside className={styles.joinPanel}><h2>Join this group</h2><div className={styles.panelRow}><span>One item</span><strong>{sgd(hosted.price_cents ?? 0)}</strong></div><div className={`${styles.panelRow} ${styles.pickupRow}`}><span>Pickup</span><strong>{PICKUP.address}</strong></div><Link href={`/checkout/${slug}`} className={styles.joinButton}>Continue to checkout</Link><HostedShare /><small>Test purchase only. No item is ordered or prepared for pickup.</small></aside></div>
    </main></div>;
  }

  const campaign = getCampaign(slug);
  if (!campaign) notFound();
  const displayPrice = campaign.retailCents;
  return <div className={styles.page}><SiteHeader /><main className={styles.main}>
    <Link href="/campaign" className={styles.back}>← All group buys</Link>
    <div className={styles.layout}><div className={styles.primary}>
      {campaign.imageSrc ? <div className={styles.productImage}><Image src={campaign.imageSrc} alt={campaign.imageAlt ?? campaign.name} fill priority sizes="(max-width: 700px) 100vw, 620px" /></div> : <div className={styles.imageFallback}><span>OFFICIAL REFERENCE</span><strong>Dyson soft roller cleaner head</strong></div>}
      <span className={styles.eyebrow}>{campaign.category.toUpperCase()} · {campaign.isReferenceOnly ? "PRICE COMPARISON" : "PRODUCT IDEA"}</span>
      <h1>{campaign.name}</h1><div className={styles.price}><strong>{sgd(displayPrice)}</strong><span>observed retail reference</span></div>
      <p className={styles.match}><strong>{campaign.matchLabel}.</strong> {campaign.matchNote}</p>
      {!campaign.isReferenceOnly && <p className={styles.warning}>This is a research idea. A group price becomes available after platform review and supplier sourcing.</p>}
      <section className={styles.source}><h2>Source listings</h2><div className={styles.sourceRow}><div><strong>{campaign.retailSourceLabel ?? "Retail listing"}</strong><span>{campaign.retailListingTitle ?? campaign.name}</span></div><div><a href={campaign.retailUrl} target="_blank" rel="noopener noreferrer">View listing ↗</a></div></div><div className={styles.sourceRow}><div><strong>{campaign.isReferenceOnly ? "Compatible replacement" : "Possible supplier listing"}</strong><span>{campaign.isReferenceOnly ? "A different, third-party product" : "Product match and supply terms need platform review"}</span></div><div><a href={campaign.wholesaleUrl} target="_blank" rel="noopener noreferrer">View source ↗</a></div></div>{campaign.retailPriceNote && <p>{campaign.retailPriceNote}</p>}</section>
    </div><aside className={styles.joinPanel}><h2>{campaign.isReferenceOnly ? "Compare products" : "Bring this idea to the community"}</h2><div className={styles.panelRow}><span>Retail reference</span><strong>{sgd(displayPrice)}</strong></div><ItemActions campaign={campaign} /><small>{campaign.isReferenceOnly ? "The compatible replacement is a different product." : "Starting a campaign takes about 30 seconds. No payment is needed."}</small></aside><div className={styles.detailBody}>
      {!campaign.isReferenceOnly && <section className={styles.nextSteps}><h2>How a group buy starts</h2><ol><li>You confirm the product and variant.</li><li>We review it and find a supplier offer.</li><li>The community decides whether to buy at the offered prices.</li></ol></section>}
      <p className={styles.footnote}>Retail references are research snapshots. Availability and product identity require platform review. A group price appears only after a supplier offer is approved.</p>
    </div></div>
  </main></div>;
}
