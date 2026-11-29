"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import SiteHeader from "@/app/components/SiteHeader";
import { sgd } from "@/lib/campaign-catalog";
import { getDemoSessionId } from "@/lib/demo-session";
import type { ClearingResult } from "@/lib/clearing";
import type { Phase } from "@/lib/hosted";
import { interestTarget, phaseLabel } from "@/lib/hosted-display";
import HostedShare from "./HostedShare";
import styles from "./hosted-buy.module.css";

type Snapshot = {
  phase: Phase; accepting: boolean; subscribers: number; progress: ClearingResult;
  finalCents: number | null; finalUnits: number | null; deadline: number | null;
  retailCents: number; observedAt: number | null; simulated: boolean;
  subscribed?: boolean;
  commitment?: { id: number; status: string; max_cents: number; qty: number } | null;
};
type Props = Snapshot & {
  id: number; title: string; variant: string; description: string; source: string; image?: string;
  hostName: string; hostKind: "PLATFORM" | "MEMBER"; demo: boolean;
  paymentMode: "simulation" | "stripe-test";
};

const formatDate = (seconds: number) => new Date(seconds * 1000).toLocaleString("en-SG", {
  timeZone: "Asia/Singapore", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
});

export default function HostedBuy(props: Props) {
  const [state, setState] = useState<Snapshot>(props);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let stopped = false;
    const refresh = async () => {
      try {
        const response = await fetch("/api/hosted?campaignId=" + props.id + "&sessionId=" + getDemoSessionId(), { cache: "no-store" });
        if (response.ok && !stopped) setState(await response.json());
      } catch { /* Keep the last good snapshot. */ }
    };
    void refresh();
    const timer = window.setInterval(refresh, 4000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [props.id]);

  async function subscribe() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/hosted", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "subscribe", id: props.id, sessionId: getDemoSessionId() }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setState(current => ({ ...current, subscribed: true, subscribers: current.subscribers + 1 }));
      setMessage("Saved to Activity.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save your interest."); }
    finally { setBusy(false); }
  }

  const gathering = state.phase === "GATHERING_INTEREST" || state.phase === "SOURCING";
  const finished = ["PROCUREMENT", "FULFILLING", "COMPLETED"].includes(state.phase);
  const firstTier = state.progress.tiers[0];
  const shownPrice = state.progress.priceCents ?? firstTier?.priceCents ?? null;
  const nextTier = state.progress.tiers.find(tier => !tier.met && tier.priceCents < (shownPrice ?? Infinity));
  const joined = state.progress.tiers.reduce((count, tier) => Math.max(count, tier.demand), 0);
  const status = state.commitment?.status;
  const pending = status === "PENDING";
  const committed = status === "HELD" || status === "CAPTURED";
  const canJoin = state.accepting && !pending && !committed;
  const canFollow = gathering && !state.subscribed;
  const joinHref = "/checkout/hosted-" + props.id;
  const remaining = nextTier ? Math.max(0, nextTier.moq - nextTier.demand) : 0;
  const pickup = <div className={styles.pickupRow}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></svg><div><strong>Pickup in Singapore</strong><span>3 points at checkout</span></div></div>;
  const actions = <div className={styles.actions}>
    {gathering && <button type="button" className={styles.primaryAction} disabled={busy || state.subscribed} onClick={subscribe}>{state.subscribed ? "Following group" : busy ? "Saving…" : "Follow group"}</button>}
    {state.accepting && pending && <Link href={joinHref} className={styles.primaryAction}>Finish payment</Link>}
    {canJoin && <Link href={joinHref} className={styles.primaryAction}>Join group</Link>}
    {finished && status === "CAPTURED" && state.commitment ? <Link href={"/orders/" + state.commitment.id} className={styles.primaryAction}>View order</Link> : (committed || finished) && <Link href="/activity" className={styles.primaryAction}>View activity</Link>}
    {state.phase === "ACTIVE" && !state.accepting && !committed && <p className={styles.stateMessage}>Joining is closed.</p>}
    {state.phase === "ACTIVE" && <p className={styles.holdNote}>Card hold at checkout. Final price charged only if the group clears.</p>}
    {message && <p className={styles.feedback} role="status">{message}</p>}
  </div>;

  return <div className={styles.page}><SiteHeader /><main className={styles.main}>
    <Link href="/campaign" className={styles.back}>← Discover groups</Link>
    <div className={styles.hero}>
      <div className={styles.media}>
        {props.image ? <Image src={props.image} alt={props.title} fill priority sizes="(max-width: 720px) 100vw, 55vw" /> : <div className={styles.imageFallback}>The Collective</div>}
        {props.demo && <span className={styles.demoBadge}>Demo campaign</span>}
      </div>
      <div className={styles.buyArea}>
        <div className={styles.meta}><span className={styles.status}>{phaseLabel(state.phase)}</span><span>Hosted by {props.hostKind === "PLATFORM" ? "The Collective" : props.hostName}</span></div>
        <h1>{props.title}</h1>
        {props.variant && <p className={styles.variant}>{props.variant}</p>}
        {props.description && !(props.demo && state.phase === "ACTIVE") && <p className={styles.description}>{props.description}</p>}

        {state.phase === "ACTIVE" && <>
          <div className={styles.priceArea} aria-label="Price comparison">
            <div><span className={styles.label}>GROUP PRICE · PER ITEM</span><div className={styles.mainPrice}>{shownPrice !== null ? sgd(shownPrice) : "Offer pending"}</div>{nextTier && <small className={styles.priceTeaser}>Next: {sgd(nextTier.priceCents)} at {nextTier.moq} items</small>}</div>
            {state.retailCents > 0 && <div className={styles.retail}><span>Retail reference</span><del>{sgd(state.retailCents)}</del></div>}
          </div>
          {pickup}
          {actions}
          <section className={styles.groupBox} aria-label="Group prices and progress">
            <div className={styles.groupHead}><div><span className={styles.label}>BUY TOGETHER</span><h2>More join. Everyone pays less.</h2></div><strong>{joined} joined</strong></div>
            <div className={styles.tierGrid}>{state.progress.tiers.map((tier, index) =>
              <div key={tier.moq} className={index === 0 ? styles.startingTier : styles.futureTier}>
                <span>{tier.moq}+ items</span><strong>{sgd(tier.priceCents)}</strong><small>per item</small>
              </div>)}</div>
            {nextTier && <><div className={styles.meter} aria-hidden="true"><span style={{ width: Math.min(100, nextTier.demand / nextTier.moq * 100) + "%" }} /></div><p className={styles.nextPrice}>{remaining} more {remaining === 1 ? "item" : "items"} to unlock {sgd(nextTier.priceCents)} each</p></>}
            {state.deadline && <p className={styles.deadline}>Closes {formatDate(state.deadline)} SGT</p>}
          </section>
        </>}

        {gathering && <section className={styles.groupBox}><div className={styles.groupHead}><div><span className={styles.label}>GROUP IN PROGRESS</span><h2>{state.subscribers} interested</h2></div></div><div className={styles.meter}><span style={{ width: Math.min(100, state.subscribers / interestTarget * 100) + "%" }} /></div><p className={styles.nextPrice}>Follow for an update when buying opens.</p></section>}
        {finished && state.finalCents !== null && <div className={styles.finalPrice}><strong>{sgd(state.finalCents)}</strong><span>final price per item · {state.finalUnits} items cleared</span></div>}
        {state.phase === "CANCELLED" && <p className={styles.stateMessage}>This group did not proceed. See Activity for your payment outcome.</p>}

        {state.phase !== "ACTIVE" && <>{pickup}{actions}</>}
        <div className={styles.share}><HostedShare /></div>
      </div>
    </div>
    {(props.source || state.simulated) && <details className={styles.more}><summary>Product source & demo details</summary><div>{props.source && <p><a href={props.source} target="_blank" rel="noopener noreferrer">View original product listing ↗</a>{state.observedAt ? " · Retail reference noted " + formatDate(state.observedAt) + " SGT" : ""}</p>}{state.simulated && <p>Group progress may include simulated background purchases. Collection is simulated; no physical pickup is arranged.</p>}</div></details>}
  </main>
    {(canJoin || canFollow) && <div className={styles.mobileAction}><div><small>{canJoin ? "Group price from" : "Forming group"}</small><strong>{canJoin && shownPrice !== null ? sgd(shownPrice) + " / item" : state.subscribers + " interested"}</strong></div>{canJoin ? <Link href={joinHref}>Join group</Link> : <button type="button" disabled={busy} onClick={subscribe}>{busy ? "Saving…" : "Follow group"}</button>}</div>}
  </div>;
}
