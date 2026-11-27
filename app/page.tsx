import Image from "next/image";
import Link from "next/link";
import SiteHeader from "@/app/components/SiteHeader";
import styles from "./home.module.css";

export default function Home() {
  return <div className={styles.page}>
    <SiteHeader />
    <main>
      <section className={styles.hero}>
        <div className={styles.copy}>
          <span className={styles.eyebrow}>THE COLLECTIVE / BUY BETTER TOGETHER</span>
          <h1>One product category.<br /><em>Very different prices.</em></h1>
          <p>A genuine Dyson soft roller head is listed at S$139. A compatible wholesale replacement starts at about S$18. They are different products, and knowing that difference is where a smarter group buy begins.</p>
          <div className={styles.actions}><Link href="/campaign" className={styles.primary}>Explore wholesale campaigns</Link><Link href="/item/dyson-genuine-roller-head" className={styles.secondary}>See the Dyson comparison</Link></div>
          <small>Illustrative research and test checkout. The genuine Dyson part was out of stock when checked on 28 Nov 2026.</small>
        </div>
        <div className={styles.visual}>
          <div className={styles.visualLabel}>FEATURED COMPARISON</div>
          <div className={styles.visualImage}><Image src="/images/products/dyson-compatible-cleaner-head-v2.webp" alt="Compatible soft roller cleaner head listed on Lazada" fill priority sizes="(max-width: 800px) 100vw, 520px" /></div>
          <div className={styles.visualFooter}><span>Compatible replacement pictured</span><strong>Compare before joining</strong></div>
        </div>
      </section>
      <section className={styles.after}>
        <p>Discover the demand. Check the match. Join a group when the numbers make sense.</p>
        <Link href="/campaign">Browse all eight opportunities</Link>
      </section>
    </main>
  </div>;
}
