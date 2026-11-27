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
    <h2 id="action-title">Interested in this group?</h2>
    <p>{canJoin ? `The illustrative test checkout uses ${sgd(campaign.lowTierCents)} per item, based on the first quoted wholesale tier. Shipping and taxes are excluded.` : campaign.isReferenceOnly ? "This genuine Dyson item is a reference listing. The wholesale head is compatible, not genuine; explore its separate campaign to join a group." : "The first wholesale quote is above retail. Subscribe for updates while this group looks for a better price."}</p>
    <div className={styles.actionButtons}>
      {canJoin ? <Link href={`/checkout/${campaign.slug}`} className={styles.joinButton}>Pay {sgd(campaign.lowTierCents)} & join group</Link> : campaign.isReferenceOnly ? <Link href="/item/dyson-compatible-roller-head" className={styles.joinButton}>Explore compatible group</Link> : null}
      <button type="button" className={styles.subscribeButton} onClick={() => setOpen(!open)} aria-expanded={open}>Subscribe to updates</button>
    </div>
    {open && <form className={styles.subscribeForm} onSubmit={subscribe}><label htmlFor="subscribe-email">Email address</label><div><input id="subscribe-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /><button type="submit" disabled={busy}>{busy ? "Saving…" : "Subscribe"}</button></div></form>}
    {status && <p role="status" className={styles.actionStatus}>{status}</p>}
    <small>Demo only. No real order or fulfillment is offered on this page.</small>
  </section>;
}
