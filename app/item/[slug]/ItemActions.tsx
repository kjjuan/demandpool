"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { getDemoSessionId } from "@/lib/demo-session";
import { sgd, type CatalogCampaign } from "@/lib/campaign-catalog";
import styles from "./item.module.css";

export default function ItemActions({ campaign, canJoin }: { campaign: CatalogCampaign; canJoin: boolean }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const subscribe = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch("/api/demo/subscriptions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: campaign.slug, email, sessionId: getDemoSessionId() }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not subscribe.");
      setStatus("Subscribed. This demo saves your interest to your profile.");
      setOpen(false);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not subscribe.");
    } finally { setBusy(false); }
  };

  return <section className={styles.actions} aria-labelledby="action-title">
    <span className={styles.eyebrow}>NEXT STEP</span>
    <h2 id="action-title">{canJoin ? "Your share" : campaign.isReferenceOnly ? "Explore a group" : "Follow this price"}</h2>
    {canJoin ? <div className={styles.shareRow}>
      <span>1 item · shipping and tax excluded</span>
      <strong>{sgd(campaign.lowTierCents)}</strong>
    </div> : <p>{campaign.isReferenceOnly ? "The official Dyson part is genuine. The wholesale head belongs to a separate compatible-product group." : "The first wholesale quote is above retail. Follow this item while the group looks for a better price."}</p>}
    <div className={styles.actionButtons}>
      {canJoin ? <Link href={`/checkout/${campaign.slug}`} className={styles.joinButton} aria-label={`Continue to test checkout for ${sgd(campaign.lowTierCents)}`}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span>Continue to checkout</span><span className={styles.buttonArrow} aria-hidden="true">→</span></Link> : campaign.isReferenceOnly ? <Link href="/item/dyson-compatible-roller-head" className={`${styles.joinButton} ${styles.referenceButton}`}><span>Explore compatible group</span><span className={styles.buttonArrow} aria-hidden="true">→</span></Link> : null}
      <button type="button" className={styles.subscribeButton} onClick={() => setOpen(!open)} aria-expanded={open}>Subscribe to price updates</button>
    </div>
    {open && <form className={styles.subscribeForm} onSubmit={subscribe}><label htmlFor="subscribe-email">Email address</label><div><input id="subscribe-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /><button type="submit" disabled={busy}>{busy ? "Saving…" : "Subscribe"}</button></div></form>}
    {status && <p role="status" className={styles.actionStatus}>{status}</p>}
    <small>Test checkout only · no real order or shipment.</small>
  </section>;
}
