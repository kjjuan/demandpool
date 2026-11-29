"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import SiteHeader from "@/app/components/SiteHeader";
import { sgd } from "@/lib/campaign-catalog";
import { getDemoSessionId } from "@/lib/demo-session";
import styles from "./order.module.css";

type Order = {
  id: number; campaign_id: number; title: string; phase: string; qty: number;
  max_cents: number; final_cents: number; captured_cents: number; decision_at: number;
  pickup: { name: string; address: string } | null;
};

export default function OrderDetails({ id }: { id: number }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    let stopped = false;
    void fetch(`/api/hosted/orders/${id}?sessionId=${getDemoSessionId()}`, { cache: "no-store" })
      .then(async response => { if (!response.ok) throw new Error("This order is unavailable in this browser."); return response.json(); })
      .then(result => { if (!stopped) setOrder(result.order); })
      .catch(cause => { if (!stopped) setError(cause.message); })
      .finally(() => { if (!stopped) setLoading(false); });
    return () => { stopped = true; };
  }, [id]);

  return <div className={styles.page}><SiteHeader /><main className={styles.main}>
    <Link href="/activity?view=Orders" className={styles.back}>← Your orders</Link>
    {!id || error || (!loading && !order) ? <div className={styles.empty}><h1>Order unavailable</h1><p>{error || "Order not found."}</p><Link href="/activity?view=Orders">Back to Activity</Link></div> : loading ? <p role="status" className={styles.loading}>Loading order…</p> : order && <>
      <span className={styles.eyebrow}>{order.phase === "COMPLETED" ? "COLLECTION COMPLETE" : "GROUP ORDER CONFIRMED"}</span>
      <h1>{order.phase === "COMPLETED" ? "Collected together." : "Your group order."}</h1>
      <p className={styles.intro}>The group cleared at the same price for every eligible buyer.</p>
      <div className={styles.layout}><section className={styles.card} aria-label="Order summary">
        <div className={styles.cardHead}><div><span>ORDER #{order.id}</span><h2>{order.title}</h2></div><strong>{order.phase === "COMPLETED" ? "Completed" : "Confirmed"}</strong></div>
        <div className={styles.row}><span>Quantity</span><strong>{order.qty}</strong></div>
        <div className={styles.row}><span>Your maximum</span><strong>{sgd(order.max_cents)} each</strong></div>
        <div className={styles.row}><span>Final group price</span><strong>{sgd(order.final_cents)} each</strong></div>
        <div className={`${styles.row} ${styles.total}`}><span>Charged</span><strong>{sgd(order.captured_cents)}</strong></div>
        {order.max_cents > order.final_cents && <p className={styles.savings}>Your final price is {sgd((order.max_cents - order.final_cents) * order.qty)} below your maximum hold.</p>}
      </section><aside className={styles.pickup}><span>DEMO COLLECTION POINT</span><h2>{order.pickup?.name ?? "Singapore collection"}</h2><p>{order.pickup?.address ?? "See the platform for collection details."}</p><small>Collection is simulated for this demonstration. No physical pickup is arranged.</small></aside></div>
      <Link href={`/item/hosted-${order.campaign_id}`} className={styles.groupLink}>View group buy →</Link>
    </>}
  </main></div>;
}
