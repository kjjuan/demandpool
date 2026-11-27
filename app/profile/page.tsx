"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import SiteHeader from "@/app/components/SiteHeader";
import { getCampaign, sgd } from "@/lib/campaign-catalog";
import { getDemoSessionId } from "@/lib/demo-session";
import styles from "./profile.module.css";

type Order = { id: number; slug: string; amount_cents: number; customer_name: string; address_line1: string; address_line2: string; city: string; postal_code: string; status: string; created_at: number };
type Subscription = { slug: string; email: string; created_at: number };

export default function ProfilePage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const sessionId = getDemoSessionId();
    const receipt = new URLSearchParams(window.location.search).get("order");
    const load = async () => {
      try {
        if (receipt && /^\d+$/.test(receipt)) {
          const response = await fetch(`/api/demo/orders/${receipt}/confirm`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId }) });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || "Payment is still processing.");
          setMessage("Test payment complete. Your group has been added to your profile.");
        }
        const [ordersResponse, subscriptionsResponse] = await Promise.all([
          fetch(`/api/demo/orders?sessionId=${encodeURIComponent(sessionId)}`, { cache: "no-store" }),
          fetch(`/api/demo/subscriptions?sessionId=${encodeURIComponent(sessionId)}`, { cache: "no-store" }),
        ]);
        if (!ordersResponse.ok || !subscriptionsResponse.ok) throw new Error("Could not load your demo profile.");
        setOrders((await ordersResponse.json()).orders);
        setSubscriptions((await subscriptionsResponse.json()).subscriptions);
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Could not load your demo profile.");
      } finally { setLoading(false); }
    };
    void load();
  }, []);

  return <div className={styles.page}>
    <SiteHeader />
    <main className={styles.main}>
      <span className={styles.eyebrow}>YOUR COLLECTIVE / DEMO PROFILE</span>
      <h1>Good things,<br />bought together.</h1>
      <p className={styles.lead}>Your test group purchases and saved updates, all in one place.</p>
      {message && <p className={styles.notice} role="status">{message}</p>}
      <div className={styles.stats}><div><strong>{orders.length}</strong><span>Groups joined</span></div><div><strong>{subscriptions.length}</strong><span>Updates followed</span></div><div><strong>{sgd(orders.reduce((sum, order) => sum + order.amount_cents, 0))}</strong><span>Test purchases</span></div></div>

      <section className={styles.section} aria-labelledby="groups-title"><div className={styles.sectionHeading}><div><span className={styles.eyebrow}>YOUR PURCHASES</span><h2 id="groups-title">Joined groups</h2></div><Link href="/campaign">Explore more campaigns</Link></div>
        {loading ? <p className={styles.empty}>Loading your groups…</p> : orders.length ? <div className={styles.list}>{orders.map((order) => { const campaign = getCampaign(order.slug); return <article className={styles.row} key={order.id}>{campaign?.imageSrc && <div className={styles.photo}><Image src={campaign.imageSrc} alt={campaign.imageAlt ?? campaign.name} fill sizes="85px" /></div>}<div className={styles.rowCopy}><span>GROUP #{order.id} · TEST PURCHASE</span><h3>{campaign?.name ?? order.slug}</h3><p>Delivery to {order.city} {order.postal_code} · {new Date(order.created_at * 1000).toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric" })}</p></div><strong>{sgd(order.amount_cents)}</strong></article>; })}</div> : <p className={styles.empty}>No groups joined yet. Pick an item to try the checkout flow.</p>}
      </section>

      <section className={styles.section} aria-labelledby="updates-title"><div className={styles.sectionHeading}><div><span className={styles.eyebrow}>KEEP IN TOUCH</span><h2 id="updates-title">Price updates</h2></div></div>
        {loading ? <p className={styles.empty}>Loading subscriptions…</p> : subscriptions.length ? <div className={styles.subscriptions}>{subscriptions.map((subscription) => <Link href={`/item/${subscription.slug}`} key={subscription.slug + subscription.email}>{getCampaign(subscription.slug)?.name ?? subscription.slug}<span>{subscription.email}</span></Link>)}</div> : <p className={styles.empty}>No updates followed yet.</p>}
      </section>

      <section className={styles.finalHook}><span className={styles.eyebrow}>THE COLLECTIVE</span><h2>One better buy is a start.<br />The next one starts with you.</h2><Link href="/campaign">Find your next group</Link><p>All purchases shown here are test transactions. No products are ordered or shipped.</p></section>
    </main>
  </div>;
}
