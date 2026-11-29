"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import SiteHeader from "@/app/components/SiteHeader";
import { getDemoSessionId } from "@/lib/demo-session";
import { collectionPoints } from "@/lib/pickup";
import styles from "./profile.module.css";

type Account = { name: string; email: string; pickup_id: string; address_line1: string; address_line2: string; postal_code: string };
type Counts = { following: number; created: number; orders: number };
type PreviousOrder = { id: number; title: string; qty: number; captured_cents: number | null; pickup_id: string; phase: string };
export default function ProfilePage() {
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [counts, setCounts] = useState<Counts>({ following: 0, created: 0, orders: 0 });
  const [previousOrders, setPreviousOrders] = useState<PreviousOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pickupId, setPickupId] = useState(collectionPoints[0].id);
  const [addressLine1, setAddressLine1] = useState("");
  const [addressLine2, setAddressLine2] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const receipt = new URLSearchParams(window.location.search).get("order");
    if (receipt && /^\d+$/.test(receipt)) { router.replace(`/activity?order=${receipt}`); return; }
    const sessionId = getDemoSessionId();
    void Promise.all([
      fetch(`/api/demo/account?sessionId=${sessionId}`).then(async response => { if (!response.ok) throw new Error("Could not load your profile."); return response.json(); }),
      fetch(`/api/hosted?sessionId=${sessionId}`).then(response => response.json()),
    ]).then(([result, activity]) => {
      setAccount(result.account); setName(result.account?.name ?? ""); setEmail(result.account?.email ?? "");
      setPickupId(result.account?.pickup_id ?? collectionPoints[0].id);
      setAddressLine1(result.account?.address_line1 ?? ""); setAddressLine2(result.account?.address_line2 ?? "");
      setPostalCode(result.account?.postal_code ?? "");
      const confirmed = (activity.commitments ?? []).filter((item: PreviousOrder & { status: string }) => item.status === "CAPTURED");
      setPreviousOrders(confirmed);
      setCounts({ following: activity.subscriptions?.length ?? 0, created: activity.campaigns?.length ?? 0,
        orders: confirmed.length });
    }).catch(error => setMessage(error.message)).finally(() => setLoading(false));
  }, [router]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/demo/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId: getDemoSessionId(), name, email, pickupId, addressLine1, addressLine2, postalCode }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save your details.");
      setAccount(result.account); setEditing(false); setMessage("Profile saved. Your preferred collection point will appear at checkout.");
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "Could not save your details."); }
    finally { setSaving(false); }
  }
  const pickup = collectionPoints.find(point => point.id === (account?.pickup_id ?? pickupId)) ?? collectionPoints[0];
  const initials = account?.name?.split(/\s+/).slice(0, 2).map(word => word[0]?.toUpperCase()).join("") || "C";
  return <div className={styles.page}><SiteHeader /><main className={styles.main}>
    <div className={styles.heading}><span className={styles.eyebrow}>YOUR ACCOUNT</span><h1>Your profile</h1><p>Keep your details ready for joining groups and collecting in Singapore.</p></div>
    {message && <p className={styles.notice} role="status">{message}</p>}
    <section className={styles.identity}><div className={styles.avatar} aria-hidden="true">{initials}</div><div><span>THE COLLECTIVE MEMBER</span><h2>{loading ? "Loading…" : account?.name || "Welcome to the community"}</h2><p>{account?.email || "Add your details for a smoother checkout"}</p></div><button type="button" onClick={() => setEditing(!editing)}>{editing ? "Cancel" : account ? "Edit profile" : "Add details"}</button></section>
    <div className={styles.stats}><Link href="/activity?view=Following"><strong>{counts.following}</strong><span>Following ↗</span></Link><Link href="/activity?view=Created"><strong>{counts.created}</strong><span>Created ↗</span></Link><Link href="/activity?view=Orders"><strong>{counts.orders}</strong><span>Orders ↗</span></Link></div>
    {editing && <form className={styles.contactForm} onSubmit={save}><h2>Your details</h2><div className={styles.formGrid}><label>Your name<input value={name} onChange={event => setName(event.target.value)} minLength={2} maxLength={80} autoComplete="name" required /></label><label>Email<input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" required /></label></div><p className={styles.formHint}>Singapore address · for your account only. Group orders go to your chosen pickup point.</p><label>Street address<input value={addressLine1} onChange={event => setAddressLine1(event.target.value)} maxLength={120} autoComplete="street-address" placeholder="Block and street" /></label><div className={styles.formGrid}><label>Unit number (optional)<input value={addressLine2} onChange={event => setAddressLine2(event.target.value)} maxLength={40} placeholder="#01-01" /></label><label>Singapore postal code<input value={postalCode} onChange={event => setPostalCode(event.target.value)} inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="postal-code" placeholder="Six digits" /></label></div><label>Preferred Singapore collection point<select value={pickupId} onChange={event => setPickupId(event.target.value)}>{collectionPoints.map(point => <option key={point.id} value={point.id}>{point.name}</option>)}</select></label><button type="submit" disabled={saving}>{saving ? "Saving…" : "Save profile"}</button></form>}
    <div className={styles.detailsGrid}><section className={styles.detailCard}><span className={styles.eyebrow}>COLLECTION</span><h2>Your preferred pickup</h2><strong>{pickup.name}</strong><p>{pickup.address}</p><small>You can choose another point for an individual order at checkout. Collection is simulated in this demo.</small>{!editing && <button type="button" onClick={() => setEditing(true)}>Change preference ↗</button>}</section>
      <section className={styles.detailCard}><span className={styles.eyebrow}>ADDRESS · SINGAPORE</span><h2>Your address</h2>{account?.address_line1 ? <><strong>{account.address_line1}</strong><p>{account.address_line2 ? `${account.address_line2} · ` : ""}Singapore {account.postal_code}</p></> : <p>No address saved yet. Pickup is chosen separately for each order.</p>}<small>We do not deliver group orders to this address.</small>{!editing && <button type="button" onClick={() => setEditing(true)}>{account?.address_line1 ? "Edit address ↗" : "Add address ↗"}</button>}</section></div>
    <section className={styles.orders}><div className={styles.ordersHead}><div><span className={styles.eyebrow}>ORDER HISTORY</span><h2>Previous orders</h2></div><Link href="/activity?view=Orders">See all ↗</Link></div>{previousOrders.length ? previousOrders.slice(0, 3).map(order => <Link key={order.id} href={`/orders/${order.id}`} className={styles.orderRow}><div><strong>{order.title}</strong><span>{order.qty} {order.qty === 1 ? "item" : "items"} · {collectionPoints.find(point => point.id === order.pickup_id)?.name ?? "Singapore pickup"}</span></div><span>{order.phase === "COMPLETED" ? "Completed" : "Confirmed"} ↗</span></Link>) : <div className={styles.orderEmpty}><p>Your confirmed group purchases will appear here with their final price and collection point.</p><Link href="/campaign">Explore groups ↗</Link></div>}</section>
    <section className={styles.quickLinks}><Link href="/activity">See all activity ↗</Link><Link href="/campaign">Discover campaigns ↗</Link><Link href="/start">Start a group buy ↗</Link></section>
    <p className={styles.footnote}>This demo account belongs to this browser. Sign-in and real collection are not enabled.</p>
  </main></div>;
}
