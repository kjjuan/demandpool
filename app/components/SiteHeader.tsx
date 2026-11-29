"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getDemoSessionId } from "@/lib/demo-session";
import styles from "./site-header.module.css";

export default function SiteHeader({ onShare }: { item?: boolean; onShare?: () => void }) {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let stopped = false;
    const refresh = async () => {
      try {
        const response = await fetch(`/api/hosted/notifications?sessionId=${getDemoSessionId()}`);
        if (response.ok && !stopped) setUnread((await response.json()).unread ?? 0);
      } catch { /* Keep navigation available if updates cannot load. */ }
    };
    void refresh();
    const timer = window.setInterval(refresh, 15000);
    const read = () => setUnread(0);
    window.addEventListener("demandpool-notifications-read", read);
    return () => { stopped = true; window.clearInterval(timer); window.removeEventListener("demandpool-notifications-read", read); };
  }, []);
  const destinations = [{ href: "/campaign", label: "Discover", icon: "⌕" }, { href: "/start", label: "Create", icon: "+" },
    { href: "/activity", label: "Activity", icon: "◷" }, { href: "/profile", label: "Profile", icon: "◌" }];
  return <><header className={styles.header}>
    <div className={styles.inner}>
      <Link href="/" className={styles.brand} aria-label="The Collective home">collective<span>.</span></Link>
      <nav className={styles.nav} aria-label="Main navigation">
        {destinations.map(item => <Link key={item.href} href={item.href} aria-current={pathname.startsWith(item.href) ? "page" : undefined}
          className={item.href === "/activity" ? styles.activityLink : undefined}>{item.label}{item.href === "/activity" && unread > 0 && <span className={styles.noticeDot} aria-hidden="true" />}</Link>)}
        {onShare && <button type="button" className={styles.share} onClick={onShare} aria-label="Share this item">Share</button>}
      </nav>
    </div>
  </header><nav className={styles.mobileNav} aria-label="Mobile navigation">{destinations.map(item =>
    <Link key={item.href} href={item.href} aria-current={pathname.startsWith(item.href) ? "page" : undefined} aria-label={item.href === "/activity" && unread ? `Activity, ${unread} new updates` : item.label}>
      <span className={styles.mobileIcon} aria-hidden="true">{item.icon}{item.href === "/activity" && unread > 0 && <i className={styles.mobileDot} />}</span><span>{item.label}</span>
    </Link>)}</nav></>;
}
