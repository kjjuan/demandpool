"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import SiteHeader from "@/app/components/SiteHeader";
import { sgd, type CatalogCampaign } from "@/lib/campaign-catalog";
import { getDemoSessionId } from "@/lib/demo-session";
import styles from "./checkout.module.css";

type Pending = { orderId: number; amountCents: number; mock: boolean; clientSecret?: string; publishableKey?: string };

async function confirmOrder(orderId: number, sessionId: string) {
  const response = await fetch(`/api/demo/orders/${orderId}/confirm`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not confirm payment.");
}

function StripePayment({ pending, sessionId, onError }: { pending: Pending; sessionId: string; onError: (error: string) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const pay = async () => {
    if (!stripe || !elements) return;
    setBusy(true);
    onError("");
    try {
      const { error, paymentIntent } = await stripe.confirmPayment({ elements, confirmParams: { return_url: `${window.location.origin}/profile?order=${pending.orderId}` }, redirect: "if_required" });
      if (error) throw new Error(error.message || "Payment did not complete.");
      if (paymentIntent?.status !== "succeeded") throw new Error("Payment is still processing. Check your profile shortly.");
      await confirmOrder(pending.orderId, sessionId);
      router.push(`/profile?order=${pending.orderId}`);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Payment did not complete.");
      setBusy(false);
    }
  };

  return <div className={styles.paymentElement}><PaymentElement /><button type="button" className={styles.primaryButton} onClick={pay} disabled={busy || !stripe}>{busy ? "Processing…" : `Pay ${sgd(pending.amountCents)} in test mode`}</button><p>Stripe test card: 4242 4242 4242 4242 · any future expiry · any CVC.</p></div>;
}

export default function CheckoutFlow({ campaign }: { campaign: CatalogCampaign }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [city, setCity] = useState("Singapore");
  const [postal, setPostal] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [sessionId, setSessionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const stripePromise = useMemo(() => pending?.publishableKey ? loadStripe(pending.publishableKey) : null, [pending]);

  const submitAddress = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const currentSession = getDemoSessionId();
    setSessionId(currentSession);
    try {
      const response = await fetch("/api/demo/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: campaign.slug, sessionId: currentSession, name, email, address: { line1, line2, city, postal } }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not prepare payment.");
      setPending(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not prepare payment.");
    } finally { setBusy(false); }
  };

  const completeMock = async () => {
    if (!pending) return;
    setBusy(true);
    setError("");
    try {
      await confirmOrder(pending.orderId, sessionId);
      router.push(`/profile?order=${pending.orderId}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete the demo payment.");
      setBusy(false);
    }
  };

  return <div className={styles.page}>
    <SiteHeader item />
    <main className={styles.main}>
      <Link href={`/item/${campaign.slug}`} className={styles.back}>← Back to item</Link>
      <div className={styles.heading}><span>TEST GROUP CHECKOUT</span><h1>{pending ? "Payment" : "Delivery details"}</h1><p>{pending ? "Review the amount and complete the test payment." : "Enter your address before continuing to the payment step."}</p></div>
      <div className={styles.layout}>
        <section className={styles.formCard} aria-label={pending ? "Payment" : "Delivery address"}>
          <div className={styles.steps}><span className={pending ? styles.completeStep : styles.activeStep}>{pending ? "✓ Address" : "1 Address"}</span><span className={pending ? styles.activeStep : ""}>2 Payment</span><span>3 Profile</span></div>
          {!pending ? <form onSubmit={submitAddress} className={styles.form}>
            <div className={styles.two}><label>Full name<input value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={80} autoComplete="name" /></label><label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" /></label></div>
            <label>Address line 1<input value={line1} onChange={(event) => setLine1(event.target.value)} required minLength={5} maxLength={160} autoComplete="address-line1" /></label>
            <label>Address line 2 <span>(optional)</span><input value={line2} onChange={(event) => setLine2(event.target.value)} maxLength={160} autoComplete="address-line2" /></label>
            <div className={styles.two}><label>City<input value={city} onChange={(event) => setCity(event.target.value)} required autoComplete="address-level2" /></label><label>Postal code<input value={postal} onChange={(event) => setPostal(event.target.value)} required pattern="[0-9]{6}" inputMode="numeric" maxLength={6} autoComplete="postal-code" /></label></div>
            <p className={styles.country}>Delivery country: Singapore</p>
            <button className={styles.primaryButton} type="submit" disabled={busy}>{busy ? "Preparing…" : "Continue to test payment"}</button>
          </form> : pending.mock ? <div className={styles.mockPayment}><span>DEMO PAYMENT</span><h2>{sgd(pending.amountCents)}</h2><p>No Stripe keys are configured, so this completes a simulated payment. No card will be charged.</p><button className={styles.primaryButton} onClick={completeMock} disabled={busy}>{busy ? "Finishing…" : "Confirm test purchase"}</button></div> : stripePromise && pending.clientSecret ? <Elements stripe={stripePromise} options={{ clientSecret: pending.clientSecret, appearance: { theme: "stripe", variables: { colorPrimary: "#173e33" } } }}><StripePayment pending={pending} sessionId={sessionId} onError={setError} /></Elements> : <p>Stripe test payment is unavailable.</p>}
          {error && <p className={styles.error} role="alert">{error}</p>}
        </section>
        <aside className={styles.summary}>
          {campaign.imageSrc && <div className={styles.summaryImage}><Image src={campaign.imageSrc} alt={campaign.imageAlt ?? campaign.name} fill sizes="260px" /></div>}
          <span>YOUR GROUP ITEM</span><h2>{campaign.name}</h2>
          <div><span>Illustrative group price</span><strong>{sgd(campaign.lowTierCents)}</strong></div>
          <div><span>Shipping and tax</span><strong>Not included</strong></div>
          <div className={styles.total}><span>Test payment</span><strong>{sgd(campaign.lowTierCents)}</strong></div>
          <p>Wholesale quote and group price are illustrative. This test checkout does not create a real order or shipment.</p>
        </aside>
      </div>
    </main>
  </div>;
}
