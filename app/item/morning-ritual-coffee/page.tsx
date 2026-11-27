"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import SiteHeader from "@/app/components/SiteHeader";
import { featuredItem, previewCampaign, type CampaignItem } from "@/lib/campaign-display";
import RetailComparison from "./RetailComparison";
import styles from "./item.module.css";

type Tier = { price_cents: number; moq: number; demand: number; met: boolean };
type Snapshot = {
  mode: "mock" | "test";
  publishable_key: string;
  key_problem: string | null;
  campaign: { product: string; state: string; deadline: number; clearing_cents: number | null };
  clearing: { price_cents: number | null; tiers: Tier[] };
  counts: { buyers: number; units: number };
};
type PendingHold = { id: number; secret: string };

const money = (cents: number, decimals = 2) =>
  "$" + (cents / 100).toLocaleString("en-SG", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

async function post(path: string, data: unknown) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");
  return result;
}

function timeRemaining(deadline?: number) {
  if (!deadline) return `${Math.floor(previewCampaign.hoursLeft / 24)}d ${previewCampaign.hoursLeft % 24}h left`;
  const hours = Math.max(0, Math.floor((deadline * 1000 - Date.now()) / 3600000));
  return hours === 0 ? "Ending soon" : `${Math.floor(hours / 24)}d ${hours % 24}h left`;
}

function Icon({ name }: { name: "people" | "bag" | "bell" }) {
  const paths = {
    people: <><path d="M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m16 0v-4a4 4 0 0 1 3-3.87" /><circle cx="9" cy="6" r="4" /><path d="M16 2.13a4 4 0 0 1 0 7.75" /></>,
    bag: <path d="M5 9h14l-1 12H6L5 9Zm4 0V6a3 3 0 0 1 6 0v3" />,
    bell: <path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 9h18c0-1-3-2-3-9ZM10 21h4" />,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function ConfirmHold({ id, onDone }: { id: number; onDone: (error?: string) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    if (!stripe || !elements) return;
    setBusy(true);
    const { error, paymentIntent } = await stripe.confirmPayment({ elements, redirect: "if_required" });
    if (error) {
      setBusy(false);
      onDone(error.message || "Card confirmation failed.");
      return;
    }
    if (paymentIntent?.status !== "requires_capture") {
      setBusy(false);
      onDone("Card hold was not completed. Please try again.");
      return;
    }
    try {
      await post(`/api/commit/${id}/sync`, {});
      onDone();
    } catch (cause) {
      onDone(cause instanceof Error ? cause.message : "Could not verify the card hold.");
      setBusy(false);
    }
  };

  return <div className={styles.paymentStep}>
    <PaymentElement />
    <button type="button" className={styles.payButton} disabled={busy || !stripe} onClick={confirm}>{busy ? "Confirming…" : "Confirm card hold"}</button>
    <p>Test card: 4242 4242 4242 4242. No money is captured until the campaign closes.</p>
  </div>;
}

function CheckoutDialog({ price, state, item, onClose, onJoined }: {
  price: number;
  state: Snapshot;
  item: CampaignItem;
  onClose: () => void;
  onJoined: () => void;
}) {
  const [buyer, setBuyer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<PendingHold | null>(null);
  const stripePromise = useMemo(() => state.publishable_key ? loadStripe(state.publishable_key) : null, [state.publishable_key]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await post("/api/commit", { buyer, max: (price / 100).toFixed(2), qty: 1 });
      if (result.mock) onJoined();
      else setPending({ id: result.commitment_id, secret: result.client_secret });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not place the card hold.");
    } finally {
      setBusy(false);
    }
  };

  return <div className={styles.dialogBackdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="checkout-title">
      <div className={styles.dialogTop}><h2 id="checkout-title">Join the group</h2><button type="button" aria-label="Close checkout" onClick={onClose}>×</button></div>
      <p className={styles.dialogIntro}>Reserve one {item.unitLabel} at up to {money(price)}. If the group unlocks a lower tier, everyone pays that lower price.</p>
      {!pending ? <form onSubmit={submit} className={styles.checkoutForm}>
        <label htmlFor="buyer-name">Your name</label>
        <input id="buyer-name" value={buyer} onChange={(event) => setBuyer(event.target.value)} required maxLength={40} placeholder="Enter your name" autoFocus />
        <button className={styles.payButton} type="submit" disabled={busy || !!state.key_problem}>{busy ? "Joining…" : state.mode === "mock" ? "Join group in demo mode" : `Continue with ${money(price)} card hold`}</button>
      </form> : stripePromise ? <Elements key={pending.secret} stripe={stripePromise} options={{ clientSecret: pending.secret, appearance: { theme: "stripe", variables: { colorPrimary: "#2a2b2c" } } }}><ConfirmHold id={pending.id} onDone={(message) => message ? setError(message) : onJoined()} /></Elements> : <p>Stripe payment setup is unavailable.</p>}
      {state.key_problem && <p className={styles.dialogError}>{state.key_problem}</p>}
      {error && <p role="alert" className={styles.dialogError}>{error}</p>}
      <p className={styles.dialogFinePrint}>Cards are held now and charged only when the campaign closes. This prototype uses Stripe test mode.</p>
    </section>
  </div>;
}

export default function CampaignPage() {
  const [state, setState] = useState<Snapshot | null>(null);
  const [loadError, setLoadError] = useState("");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/state", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Campaign data could not load.");
      setState(result);
      setLoadError("");
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : "Campaign data could not load.");
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, 5000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [refresh]);

  const tiers = state?.clearing.tiers ?? previewCampaign.tiers;
  const buyers = Number(state?.counts.buyers ?? previewCampaign.buyers);
  const livePrice = state?.campaign.clearing_cents ?? state?.clearing.price_cents ?? previewCampaign.priceCents;
  const currentIndex = Math.max(0, tiers.findIndex((tier) => tier.price_cents === livePrice));
  const nextTier = tiers[currentIndex + 1];
  const nextNeeded = nextTier ? Math.max(0, nextTier.moq - nextTier.demand) : 0;
  const progress = nextTier ? Math.min(100, (nextTier.demand / nextTier.moq) * 100) : 100;
  const currentState = state?.campaign.state ?? "OPEN";
  const isOpen = currentState === "OPEN";

  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: featuredItem.name, url: window.location.href }); } catch { /* share dismissed */ }
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(window.location.href);
      setNotice("Item link copied.");
    }
  };

  return <div className={styles.page}>
    <SiteHeader item onShare={share} />
    <main className={styles.itemShell}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb"><Link href="/campaign">Campaign</Link><span>/</span><span>{featuredItem.name}</span></nav>
      {loadError && <p role="alert" className={styles.loadError}>Live campaign unavailable: {loadError}</p>}
      {notice && <p role="status" className={styles.notice}>{notice}</p>}
      <div className={styles.itemLayout}>
        <div className={styles.mainColumn}>
          <div className={styles.heroImage}><Image src={featuredItem.imageSrc} alt={featuredItem.imageAlt} fill sizes="(max-width: 720px) 100vw, 600px" priority /></div>
          <div className={styles.compareCard}><RetailComparison groupPriceCents={livePrice} item={featuredItem} /></div>
        </div>
        <div className={styles.sideColumn}>
        <section className={styles.productDetails} aria-labelledby="product-name">
          <div className={styles.productMeta}><span>{featuredItem.categoryLabel}</span><span>{featuredItem.sizeLabel}</span></div>
          <h1 id="product-name">{state?.campaign.product ?? featuredItem.name}</h1>
          <p>{featuredItem.description}</p>
          <div className={styles.priceRow}><strong>{money(livePrice, 0)}</strong><span>Current group price</span></div>
        </section>
        <section className={styles.groupSection} aria-labelledby="group-heading">
          <div className={styles.groupHeading}><h2 id="group-heading">Buy together, save more</h2><span className={styles.livePill}><i /> {isOpen ? "LIVE" : currentState}</span></div>
          <div className={styles.joined}><span><Icon name="people" />{buyers} people joined</span><span>{isOpen ? timeRemaining(state?.campaign.deadline) : "Campaign ended"}</span></div>
          <div className={styles.progress} role="progressbar" aria-label="Progress to the next price tier" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }} /></div>
          <p className={styles.unlock}>{nextTier ? `${nextNeeded} more people unlock ${money(nextTier.price_cents, 0)} per ${featuredItem.unitLabel}` : "Lowest price unlocked"}</p>
          <p className={styles.autoPrice}>Your price drops automatically as more people join.</p>
          <div className={styles.tierHeaders}><span>GROUP SIZE</span><span>PRICE / {featuredItem.unitLabel.toUpperCase()}</span></div>
          <div className={styles.tierList}>{tiers.map((tier, index) => <div className={`${styles.tier} ${index === currentIndex ? styles.currentTier : ""}`} key={tier.price_cents}><div><strong>{index === tiers.length - 1 ? `${tier.moq}+ people` : `${tier.moq}–${tiers[index + 1].moq - 1} people`}</strong><span>{index === currentIndex ? `Current group size: ${buyers} people` : tier.met ? "Price unlocked" : `Unlocks with ${Math.max(0, tier.moq - tier.demand)} more people`}</span></div><div><strong>{money(tier.price_cents, 0)}</strong>{index === currentIndex && <span>Current price</span>}</div></div>)}</div>
          <p className={styles.moq}>MOQ = minimum order quantity · 1 {featuredItem.unitLabel} per person</p>
        </section>
      <footer className={styles.checkout}>
        <div className={styles.shareRow}><div><strong>Your share</strong><span>1 {featuredItem.unitLabel} · Shipping calculated at checkout</span></div><strong>{money(livePrice)}</strong></div>
        <button type="button" className={styles.payButton} disabled={!isOpen || !state || !!loadError} onClick={() => setCheckoutOpen(true)}><Icon name="bag" />{isOpen ? `Pay ${money(livePrice)} & join group` : "Campaign closed"}</button>
        <button type="button" className={styles.subscribeButton} onClick={() => setNotice("Price update subscriptions are coming soon.")}><Icon name="bell" />Subscribe to price updates</button>
        <p>If the group unlocks a lower price, only that amount is charged.</p>
      </footer>
        </div>
      </div>
    </main>
    {checkoutOpen && state && <CheckoutDialog price={livePrice} state={state} item={featuredItem} onClose={() => setCheckoutOpen(false)} onJoined={() => { setCheckoutOpen(false); setNotice("You joined the group. Your card hold is in place."); void refresh(); }} />}
  </div>;
}
