"use client";

import Link from "next/link";
import styles from "./site-header.module.css";

export default function SiteHeader({ item = false, onShare }: { item?: boolean; onShare?: () => void }) {
  return <header className={styles.header}>
    <div className={styles.inner}>
      <div className={styles.leading}>
        {item ? <Link href="/campaign" className={styles.back} aria-label="Back to campaigns"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m14.5 5-7 7 7 7" /></svg><span>Campaigns</span></Link> : <span className={styles.sectionLabel}>GROUP PURCHASE</span>}
      </div>
      <Link href="/" className={styles.brand}>THE COLLECTIVE</Link>
      <div className={styles.trailing}>
        {item && onShare ? <button type="button" className={styles.share} aria-label="Share this item" onClick={onShare}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 15V3m0 0L8 7m4-4 4 4M5 12v8h14v-8" /></svg></button> : <Link href="/profile" className={styles.navLink}>My groups</Link>}
      </div>
    </div>
  </header>;
}
