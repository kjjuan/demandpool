import Link from "next/link";
import { connection } from "next/server";
import SiteHeader from "@/app/components/SiteHeader";
import { HostedCard } from "@/app/components/CampaignCards";
import { publishedHosted } from "@/lib/hosted";
import styles from "./home.module.css";

export default async function Home() {
  await connection();
  const hosted = await publishedHosted();
  const open = hosted.filter(item => item.phase === "ACTIVE");
  const featured = open[0] ?? hosted[0];
  const rest = hosted.filter(item => item.id !== featured?.id).slice(0, 3);
  return <div className={styles.page}><SiteHeader /><main>
    <section className={styles.hero} aria-labelledby="home-title"><div className={styles.heroInner}>
      <div className={styles.heroCopy}><span className={styles.eyebrow}>A better way to buy together · Singapore</span>
        <h1 id="home-title">Good things cost less <em>together.</em></h1>
        <p>Join a group started by a neighbour or The Collective. Follow its progress, choose your price, and collect locally.</p>
        <div className={styles.heroActions}><Link href="/campaign" className={styles.primary}>Explore group buys <span aria-hidden="true">↗</span></Link><Link href="/start" className={styles.secondary}>Have a product in mind?</Link></div>
      </div><div className={styles.heroAside}><div><strong>01</strong><span>Find a group or share a product link</span></div><div><strong>02</strong><span>We source and confirm the offer</span></div><div><strong>03</strong><span>Commit together; collect in Singapore</span></div></div>
    </div></section>
    <section className={styles.market} aria-labelledby="market-title"><div className={styles.sectionHead}><div><span className={styles.eyebrow}>THE MARKETPLACE</span><h2 id="market-title">Groups moving now</h2><p>Real campaign stages, one clear next step for each group.</p></div><Link href="/campaign">See all campaigns <span aria-hidden="true">↗</span></Link></div>
      {featured && <HostedCard campaign={featured} featured />}
      {rest.length > 0 && <div className={styles.grid}>{rest.map(item => <HostedCard key={item.id} campaign={item} />)}</div>}
      {!hosted.length && <div className={styles.empty}><h3>Be the first to start a group</h3><p>Share a product link and we’ll review it for the community.</p><Link href="/start">Start a group buy</Link></div>}
      <p className={styles.demoNote}>Sample groups are marked “Demo campaign.” Product offers and collection are illustrative.</p>
    </section>
    <section className={styles.createBanner}><div><span className={styles.eyebrow}>YOUR IDEA, OUR SUPPORT</span><h2>Found something worth sharing?</h2><p>Paste a product link. We review the details, find a supplier offer and host the group with you.</p></div><Link href="/start">Start your group <span aria-hidden="true">↗</span></Link></section>
  </main></div>;
}
