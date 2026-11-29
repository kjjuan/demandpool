"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { sgd, type CatalogCampaign } from "@/lib/campaign-catalog";
import { getDemoSessionId } from "@/lib/demo-session";
import { PICKUP, collectionPoints } from "@/lib/pickup";
import styles from "./checkout.module.css";

type Pending = { orderId: number; amountCents: number; mock: boolean; hold?: boolean; clientSecret?: string; publishableKey?: string };

async function confirmOrder(orderId: number, sessionId: string, hold = false) {
  const response = await fetch(`/api/demo/orders/${orderId}/confirm`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId, hold }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not confirm payment.");
}

function StripePayment({ pending, sessionId, onError }: { pending: Pending; sessionId: string; onError: (error: string) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const target = pending.hold ? `/activity?hold=${pending.orderId}` : `/activity?order=${pending.orderId}`;
  async function pay() {
    if (!stripe || !elements) return;
    setBusy(true); onError("");
    try {
      const { error, paymentIntent } = await stripe.confirmPayment({ elements, confirmParams: { return_url: `${window.location.origin}${target}` }, redirect: "if_required" });
      if (error) throw new Error(error.message || "Payment did not complete.");
      if (paymentIntent?.status !== (pending.hold ? "requires_capture" : "succeeded")) throw new Error("Payment is still processing. Check your account shortly.");
      await confirmOrder(pending.orderId, sessionId, pending.hold);
      router.push(target);
    } catch (cause) { onError(cause instanceof Error ? cause.message : "Payment did not complete."); setBusy(false); }
  }
  return <div className={styles.paymentElement}><PaymentElement /><button type="button" className={styles.primaryButton} onClick={pay} disabled={busy || !stripe}>{busy ? "Processing…" : pending.hold ? "Confirm card hold" : "Pay now"}</button><p>Test card: 4242 4242 4242 4242 · any future expiry · any CVC.</p></div>;
}

export default function CheckoutFlow({ campaign, conditional = false, suggestedCents }: { campaign: CatalogCampaign; conditional?: boolean; suggestedCents?: number }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [maximum, setMaximum] = useState(((suggestedCents ?? campaign.lowTierCents) / 100).toFixed(2));
  const [pickupId, setPickupId] = useState(collectionPoints[0].id);
  const [showPickupOptions, setShowPickupOptions] = useState(false);
  const maxCents = Math.round(Number(maximum) * 100);
  const total = conditional ? maxCents * quantity : campaign.lowTierCents;
  const pickup = collectionPoints.find(point => point.id === pickupId) ?? collectionPoints[0];
  const [pending, setPending] = useState<Pending | null>(null);
  const [sessionId, setSessionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const stripePromise = useMemo(() => pending?.publishableKey ? loadStripe(pending.publishableKey) : null, [pending]);

  useEffect(() => {
    const sessionId = getDemoSessionId();
    void fetch(`/api/demo/account?sessionId=${sessionId}`).then(response => response.json()).then(result => {
      if (result.account) { setName(result.account.name); setEmail(result.account.email);
        if (collectionPoints.some(point => point.id === result.account.pickup_id)) setPickupId(result.account.pickup_id); }
    }).catch(() => {});
    if (conditional && campaign.slug.startsWith("hosted-")) {
      const id = campaign.slug.slice("hosted-".length);
      void fetch(`/api/hosted?campaignId=${id}&sessionId=${sessionId}`).then(response => response.json()).then(result => {
        const commitment = result.commitment;
        if (commitment?.status === "PENDING") {
          setQuantity(commitment.qty);
          setMaximum((commitment.max_cents / 100).toFixed(2));
          if (collectionPoints.some(point => point.id === commitment.pickup_id)) setPickupId(commitment.pickup_id);
        }
      }).catch(() => {});
    }
  }, [conditional, campaign.slug]);

  async function submitContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const currentSession = getDemoSessionId(); setSessionId(currentSession);
    try {
      const response = await fetch("/api/demo/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: campaign.slug, sessionId: currentSession, name, email, maxCents, quantity, pickupId }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not prepare payment.");
      setPending(result);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not prepare payment."); }
    finally { setBusy(false); }
  }

  async function completeMock() {
    if (!pending) return;
    setBusy(true); setError("");
    try { await confirmOrder(pending.orderId, sessionId, pending.hold); router.push(pending.hold ? `/activity?hold=${pending.orderId}` : `/activity?order=${pending.orderId}`); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not complete the test purchase."); setBusy(false); }
  }

  return <div className={styles.page}><header className={styles.header}><div><Link href={`/item/${campaign.slug}`} className={styles.back}>← Back to group</Link><Link href="/" className={styles.brand}>collective<span>.</span></Link></div></header><main className={styles.main}>
    <div className={styles.heading}><span>CHECKOUT · SINGAPORE</span><h1>{pending ? "Confirm your place" : "Join the group"}</h1><div className={styles.steps} aria-label="Checkout progress"><span className={!pending ? styles.currentStep : ""}>1  Your details</span><i aria-hidden="true" /><span className={pending ? styles.currentStep : ""}>2  Card hold</span></div></div>
    <div className={styles.layout}><section className={styles.formCard} aria-label={pending ? "Payment" : "Contact and pickup"}>
      <div className={styles.cardHeading}><h2>{pending ? "Card hold" : "Your details"}</h2>{pending && <strong>{sgd(pending.amountCents)}</strong>}</div>
      {!pending ? <form id="checkout-details" onSubmit={submitContact} className={styles.form}><div className={styles.pair}><label>Your name<input value={name} onChange={event => setName(event.target.value)} required minLength={2} maxLength={80} autoComplete="name" placeholder="Your name" /></label><label>Email address<input type="email" value={email} onChange={event => setEmail(event.target.value)} required autoComplete="email" placeholder="you@example.com" /></label></div>{conditional ? <>
          <div className={styles.purchaseFields}><div className={styles.quantityField}><span>Quantity</span><div className={styles.quantityControl}><button type="button" aria-label="Decrease quantity" disabled={quantity <= 1} onClick={() => setQuantity(value => Math.max(1, value - 1))}>−</button><output aria-label="Quantity">{quantity}</output><button type="button" aria-label="Increase quantity" disabled={quantity >= 100} onClick={() => setQuantity(value => Math.min(100, value + 1))}>+</button></div></div>
            <label>Maximum per item<div className={styles.moneyInput}><span>S$</span><input type="number" min={campaign.lowTierCents / 100} max="10000" step="0.01" value={maximum} onChange={event => setMaximum(event.target.value)} required /></div></label></div>
          <div className={styles.pickupSelector}><div className={styles.pickupTop}><div><span>COLLECTION POINT</span><strong>{pickup.name}</strong></div><button type="button" onClick={() => setShowPickupOptions(value => !value)} aria-expanded={showPickupOptions} aria-controls="pickup-options">{showPickupOptions ? "Done" : "Change"}</button></div><small>{pickup.address}</small></div>
          {showPickupOptions && <fieldset id="pickup-options" className={styles.pickupChoices}><legend>Choose pickup point</legend><div>{collectionPoints.map(point => <label key={point.id} className={styles.pickupChoice}><input type="radio" name="pickup" value={point.id} checked={pickupId === point.id} onChange={() => { setPickupId(point.id); setShowPickupOptions(false); }} /><span><strong>{point.name}</strong><small>{point.address}</small></span></label>)}</div></fieldset>}
          <p className={styles.holdNote}><span aria-hidden="true">✓</span> Hold up to {sgd(total)}. Pay the final price if the group clears; otherwise the hold is released.</p>
        </> : <div className={styles.pickup}><span>FIXED PICKUP · SINGAPORE</span><strong>{PICKUP.address}</strong></div>}<button className={styles.primaryButton} type="submit" disabled={busy}>{busy ? "Preparing…" : "Continue"}</button></form>
        : pending.mock ? <div className={styles.mockPayment}><p>Demo card hold. No real card is charged.</p><button className={styles.primaryButton} type="button" onClick={completeMock} disabled={busy}>{busy ? "Finishing…" : "Confirm demo hold"}</button></div>
        : stripePromise && pending.clientSecret ? <Elements stripe={stripePromise} options={{ clientSecret: pending.clientSecret, appearance: { theme: "stripe", variables: { colorPrimary: "#163c31" } } }}><StripePayment pending={pending} sessionId={sessionId} onError={setError} /></Elements> : <p>Stripe test payment is unavailable.</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </section><aside className={styles.summary}><div className={styles.summaryProduct}>{campaign.imageSrc && <div className={styles.summaryImage}><Image src={campaign.imageSrc} alt="" fill sizes="84px" /></div>}<div><span>YOUR GROUP BUY</span><h2>{campaign.name}</h2><small>Quantity {quantity}</small></div></div>
      <div className={styles.total}><span>{conditional ? "Maximum card hold" : "Test payment"}</span><strong>{sgd(total)}</strong></div>
      <p>{pending ? pending.mock ? "Simulated payment. No real card is charged." : "Stripe test mode. No live charge." : "Final group price may be lower. Pickup is arranged after the group closes."}</p></aside></div>
  </main>{!pending && <div className={styles.mobileAction}><div><small>{conditional ? "MAXIMUM CARD HOLD" : "TEST PAYMENT"}</small><strong>{sgd(total)}</strong></div><button type="submit" form="checkout-details" disabled={busy}>{busy ? "Preparing…" : "Continue"}</button></div>}</div>;
}
