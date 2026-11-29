import Image from "next/image";
import Link from "next/link";
import { sgd, type CatalogCampaign } from "@/lib/campaign-catalog";
import type { Hosted } from "@/lib/hosted";
import { knownProduct } from "@/lib/hosted";
import { interestTarget, phaseLabel } from "@/lib/hosted-display";
import styles from "./campaign-cards.module.css";

export function CatalogCard({ campaign, eager = false }: { campaign: CatalogCampaign; eager?: boolean }) {
  return <Link href={`/item/${campaign.slug}`} className={styles.product} aria-label={`View ${campaign.name}`}>
    {campaign.imageSrc && <div className={styles.image}><Image src={campaign.imageSrc} alt={campaign.imageAlt ?? campaign.name} fill loading={eager ? "eager" : "lazy"} sizes="(max-width: 650px) 110px, (max-width: 900px) 45vw, 350px" /></div>}
    <div className={styles.body}><span>{campaign.category} · Product idea</span><h3>{campaign.cardName ?? campaign.name}</h3><div className={styles.bottom}><strong>{sgd(campaign.retailCents)} <small>retail ref.</small></strong><span>View idea</span></div></div>
  </Link>;
}

export function HostedCard({ campaign, featured = false }: { campaign: Hosted; featured?: boolean }) {
  const legacy = !campaign.phase;
  const count = legacy ? campaign.buyers ?? 0 : campaign.subscribers;
  const target = legacy ? campaign.target_buyers ?? 1 : interestTarget;
  const price = campaign.phase === "CANCELLED" ? null : campaign.final_cents ?? campaign.price_cents;
  const progress = legacy || campaign.phase === "GATHERING_INTEREST" || campaign.phase === "SOURCING";
  const product = campaign.source_url ? knownProduct(campaign.source_url) : undefined;
  const startingPrice = campaign.offer_from_cents ?? null;
  const action = campaign.phase === "ACTIVE" ? "See offer" : campaign.phase === "GATHERING_INTEREST" || campaign.phase === "SOURCING" ? "Follow group" : "View group";
  return <Link href={`/item/hosted-${campaign.id}`} className={`${styles.hosted} ${featured ? styles.featured : ""}`} aria-label={`View ${campaign.title} group buy`}>
    <div className={styles.hostedImage}>{product?.imageSrc ? <Image src={product.imageSrc} alt={product.imageAlt ?? product.name} fill sizes={featured ? "(max-width: 700px) 100vw, 600px" : "(max-width: 700px) 100vw, 360px"} /> : <span>collective<span>.</span></span>}</div>
    <div className={styles.hostedBody}><div className={styles.cardTop}><span className={styles.badge}>{phaseLabel(campaign.phase)}</span>{campaign.demo_seeded && <span className={styles.demo}>DEMO CAMPAIGN</span>}</div>
      <h3>{campaign.title}</h3>{campaign.variant && <p className={styles.variant}>{campaign.variant}</p>}
      <p className={styles.host}>By {campaign.creator_kind === "PLATFORM" ? "The Collective" : campaign.name || "a member"} · {campaign.creator_kind === "PLATFORM" ? "Platform" : "Member"}</p>
      <div className={styles.cardMeta}>{progress ? <span><strong>{count}</strong> interested <small>· gathering a group</small></span>
        : campaign.phase === "ACTIVE" ? <span><strong>{price !== null ? sgd(price) : startingPrice !== null ? `From ${sgd(startingPrice)}` : "Offer ready"}</strong><small> {price !== null ? "achievable now" : "at first tier"}</small></span>
        : <span><strong>{price !== null ? sgd(price) : phaseLabel(campaign.phase)}</strong></span>}</div>
      {progress && <div className={styles.hostedMeter} aria-label={`${count} of ${target} interest goal`}><span style={{ width: `${Math.min(100, count / target * 100)}%` }} /></div>}
      <div className={styles.cardFooter}><span>{campaign.phase === "ACTIVE" && campaign.deadline ? `Closes ${new Date(Number(campaign.deadline) * 1000).toLocaleDateString("en-SG", { day: "numeric", month: "short", timeZone: "Asia/Singapore" })}` : "Singapore pickup"}</span><strong>{action} <b aria-hidden="true">↗</b></strong></div>
    </div>
  </Link>;
}
