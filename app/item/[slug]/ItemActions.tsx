import Link from "next/link";
import type { CatalogCampaign } from "@/lib/campaign-catalog";
import styles from "./item.module.css";

export default function ItemActions({ campaign }: { campaign: CatalogCampaign }) {
  return campaign.isReferenceOnly
    ? <Link href="/item/dyson-compatible-roller-head" className={styles.joinButton}>View compatible idea</Link>
    : <Link href={`/start?url=${encodeURIComponent(campaign.retailUrl)}`} className={styles.joinButton}>Start a campaign</Link>;
}
