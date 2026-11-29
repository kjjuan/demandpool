"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import SiteHeader from "@/app/components/SiteHeader";
import { sgd, getCampaign } from "@/lib/campaign-catalog";
import { getDemoSessionId } from "@/lib/demo-session";
import { phaseLabel } from "@/lib/hosted-display";
import type { Phase } from "@/lib/hosted";
import { collectionPoints } from "@/lib/pickup";
import styles from "../profile/profile.module.css";

type Activity = {
  campaigns: { id: number; title: string; phase: Phase | null; status: string; rejection_reason: string | null }[];
  subscriptions: { id: number; title: string; phase: Phase }[];
  commitments: { id: number; campaign_id: number; title: string; phase: Phase; max_cents: number; qty: number;
    status: string; pickup_id: string; captured_cents: number | null }[];
};

type LegacySubscription = { slug: string; email: string };
type LegacyOrder = { id: number; slug: string; hosted_title: string | null; amount_cents: number; address_line2: string };
type Update = { id: number; campaign_id: number; title: string; message: string; kind: string };
const tabs = ["Overview", "Following", "Created", "Commitments", "Orders"] as const;
type Tab = typeof tabs[number];
const empty: Activity = { campaigns: [], subscriptions: [], commitments: [] };

export default function ActivityPage() {
  const [activity, setActivity] = useState<Activity>(empty);
  const [legacySubscriptions, setLegacySubscriptions] = useState<LegacySubscription[]>([]);
  const [legacy, setLegacy] = useState<LegacyOrder[]>([]);
  const [updates, setUpdates] = useState<Update[]>([]);
  const [tab, setTab] = useState<Tab>("Overview");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const sessionId = getDemoSessionId();
    const params = new URLSearchParams(window.location.search);
    const hold = params.get("hold");
    const receipt = hold ?? params.get("order");
    let disposed = false;
    const load = async () => {
      try {
        const query = new URLSearchParams({ sessionId });
        const [response, orders, subscriptions, notices] = await Promise.all([
          fetch(`/api/hosted?${query}`), fetch(`/api/demo/orders?${query}`), fetch(`/api/demo/subscriptions?${query}`),
          fetch(`/api/hosted/notifications?${query}`),
        ]);
        if (!response.ok || !orders.ok || !subscriptions.ok || !notices.ok) throw new Error("Could not load activity.");
        const [data, old, followed, noticeData] = await Promise.all([response.json(), orders.json(), subscriptions.json(), notices.json()]);
        if (!disposed) { setActivity(data); setLegacy(old.orders); setLegacySubscriptions(followed.subscriptions); setUpdates(noticeData.updates); }
        if (noticeData.unread && !disposed) {
          void fetch("/api/hosted/notifications", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId }) }).then(response => {
              if (response.ok) window.dispatchEvent(new Event("demandpool-notifications-read"));
            }).catch(() => {});
        }
      } catch (error) {
        if (!disposed) setMessage(error instanceof Error ? error.message : "Could not load activity.");
      } finally { if (!disposed) setLoading(false); }
    };
    async function initialise() {
      if (receipt && /^\d+$/.test(receipt)) {
        const view = hold ? "Commitments" : "Orders";
        setTab(view);
        try {
          const response = await fetch(`/api/demo/orders/${receipt}/confirm`, { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId, hold: Boolean(hold) }) });
          const result = await response.json();
          if (!disposed) setMessage(response.ok ? (hold ? "Card hold confirmed. Your final price is set when the group closes." : "Test purchase confirmed.") : result.error);
        } catch { if (!disposed) setMessage("Could not confirm payment status."); }
        if (!disposed) window.history.replaceState(null, "", `/activity?view=${view}`);
      }
      const view = params.get("view");
      if (view && tabs.includes(view as Tab)) setTab(view as Tab);
      if (!disposed) await load();
    }
    void initialise();
    const timer = window.setInterval(load, 5000);
    return () => { disposed = true; window.clearInterval(timer); };
  }, []);

  const orders = activity.commitments.filter(item => item.status === "CAPTURED" && ["PROCUREMENT", "FULFILLING", "COMPLETED"].includes(item.phase));
  const needsAction = activity.commitments.filter(item => item.status === "PENDING");
  const activeFollowing = activity.subscriptions.filter(item => item.phase === "ACTIVE");
  const hasActivity = activity.campaigns.length + activity.subscriptions.length + activity.commitments.length + legacy.length + legacySubscriptions.length > 0;
  return <div className={styles.page}><SiteHeader /><main className={styles.main}>
    <div className={styles.heading}><span className={styles.eyebrow}>YOUR SPACE</span><h1>Your activity</h1><p>One place for the groups you follow, the ones you start, and your purchases.</p></div>
    {!loading && <div className={styles.summaryCards}><button type="button" onClick={() => setTab("Following")}><strong>{activity.subscriptions.length + legacySubscriptions.length}</strong><span>Following</span></button><button type="button" onClick={() => setTab("Created")}><strong>{activity.campaigns.length}</strong><span>Created</span></button><button type="button" onClick={() => setTab("Orders")}><strong>{orders.length + legacy.length}</strong><span>Orders</span></button></div>}
    {updates.length > 0 && <section className={styles.updates} aria-label="Updates"><div className={styles.sectionTitle}><h2>Latest updates</h2><span>From groups you follow</span></div><div>{updates.slice(0, 3).map(update =>
      <Link key={update.id} href={`/item/hosted-${update.campaign_id}`}><strong>{update.title}</strong><span>{update.message}</span></Link>)}</div></section>}
    <div className={styles.tabs} aria-label="Activity filters">{tabs.map(filter =>
      <button type="button" key={filter} aria-pressed={tab === filter} onClick={() => setTab(filter)}>{filter}</button>)}</div>
    {message && <p className={styles.notice} role="status">{message}</p>}
    {loading ? <p role="status">Loading activity…</p> : <section className={styles.section} aria-label={tab}>
      {tab === "Overview" && <div className={styles.overview}>
        {!hasActivity && <div className={styles.welcome}><span>WELCOME TO THE COLLECTIVE</span><h2>Your group buy journey starts here.</h2><p>Browse existing campaigns first. Follow one to get updates, or share a link to start your own.</p><Link href="/campaign">Explore groups ↗</Link></div>}
        {needsAction.length > 0 && <section className={styles.actionPanel}><div className={styles.sectionTitle}><h2>Needs your attention</h2><span>{needsAction.length} {needsAction.length === 1 ? "item" : "items"}</span></div><div className={styles.list}>{needsAction.map(item => <Item key={item.id} id={item.campaign_id} title={item.title} status="Finish card hold" detail="Your place is reserved briefly. Finish authorisation to join." />)}</div></section>}
        {activeFollowing.filter(item => !needsAction.some(commitment => commitment.campaign_id === item.id)).length > 0 && <section className={styles.actionPanel}><div className={styles.sectionTitle}><h2>Open to join</h2><span>Groups you follow</span></div><div className={styles.list}>{activeFollowing.filter(item => !needsAction.some(commitment => commitment.campaign_id === item.id)).map(item => <Item key={item.id} id={item.id} title={item.title} status="Offer ready" detail="Review the supplier offer and choose whether to commit." />)}</div></section>}
        {hasActivity && <section><div className={styles.sectionTitle}><h2>Following</h2><button type="button" onClick={() => setTab("Following")}>View all ↗</button></div><div className={styles.list}>{activity.subscriptions.slice(0, 3).map(item => <Item key={item.id} id={item.id} title={item.title} status={phaseLabel(item.phase)} />)}{!activity.subscriptions.length && <p className={styles.empty}>Find a group you like and follow its progress. <Link href="/campaign">Discover groups ↗</Link></p>}</div></section>}
        {hasActivity && <section><div className={styles.sectionTitle}><h2>Created by you</h2><button type="button" onClick={() => setTab("Created")}>View all ↗</button></div><div className={styles.list}>{activity.campaigns.slice(0, 3).map(item => <Item key={item.id} id={item.status === "PUBLISHED" ? item.id : undefined} title={item.title} status={item.status === "SUBMITTED" ? "In review" : item.status === "DECLINED" ? "Declined" : phaseLabel(item.phase)} detail={item.rejection_reason ?? undefined} />)}{!activity.campaigns.length && <p className={styles.empty}>Have a product in mind? <Link href="/start">Start a group ↗</Link></p>}</div></section>}
        {orders.length + legacy.length > 0 && <section><div className={styles.sectionTitle}><h2>Your orders</h2><button type="button" onClick={() => setTab("Orders")}>View all ↗</button></div><div className={styles.list}>{orders.slice(0, 2).map(item => <Item key={item.id} href={`/orders/${item.id}`} title={item.title} status={item.phase === "COMPLETED" ? "Completed" : "Confirmed"} detail={`${item.qty} items · ${collectionPoints.find(point => point.id === item.pickup_id)?.name ?? "Singapore pickup"}`} />)}</div></section>}
      </div>}
      {tab === "Following" && <div className={styles.list}>{activity.subscriptions.map(item =>
        <Item key={item.id} id={item.id} title={item.title} status={phaseLabel(item.phase)}
          detail={item.phase === "ACTIVE" ? "Purchasing is now open. View the group to join." : undefined} />)}
        {legacySubscriptions.map(item => <Item key={item.slug + item.email} slug={item.slug} title={getCampaign(item.slug)?.name ?? item.slug} status="Price updates" />)}
        {!activity.subscriptions.length && !legacySubscriptions.length && <p className={styles.empty}>No subscriptions yet. <Link href="/campaign">Discover group buys</Link>.</p>}</div>}
      {tab === "Created" && <div className={styles.list}>{activity.campaigns.map(item =>
        <Item key={item.id} id={item.status === "PUBLISHED" ? item.id : undefined} title={item.title}
          status={item.status === "SUBMITTED" ? "In review" : item.status === "DECLINED" ? "Rejected" : phaseLabel(item.phase)}
          detail={item.rejection_reason ?? undefined} />)}
        {!activity.campaigns.length && <p className={styles.empty}>No campaigns created. <Link href="/start">Create a campaign</Link>.</p>}</div>}
      {tab === "Commitments" && <div className={styles.list}>{activity.commitments.map(item =>
        <Item key={item.id} id={item.campaign_id} title={item.title}
          status={item.status === "HELD" ? "Card hold confirmed" : item.status === "CANCELLED" ? "Authorisation released" :
            item.status === "REFUNDED" ? "Refund issued" : item.status === "CAPTURED" ? "Payment captured" : "Awaiting authorisation"}
          detail={`${item.qty} × up to ${sgd(item.max_cents)}`} />)}
        {!activity.commitments.length && <p className={styles.empty}>No payment commitments yet.</p>}</div>}
      {tab === "Orders" && <div className={styles.list}>
        {orders.map(item => {
          const pickup = collectionPoints.find(point => point.id === item.pickup_id);
          return <Item key={item.id} href={`/orders/${item.id}`} title={item.title} status={item.phase === "COMPLETED" ? "Completed" : "Confirmed"}
            detail={`${item.qty} × ${sgd((item.captured_cents ?? 0) / item.qty)} · ${pickup?.address ?? "See campaign"}`} />;
        })}
        {legacy.map(item => <Item key={`old-${item.id}`} slug={item.slug} title={item.hosted_title ?? getCampaign(item.slug)?.name ?? item.slug}
          status="Test purchase" detail={`${sgd(item.amount_cents)} · ${item.address_line2}`} />)}
        {!orders.length && !legacy.length && <p className={styles.empty}>No confirmed orders yet.</p>}
      </div>}
    </section>}
  </main></div>;
}

function Item({ id, slug, href, title, status, detail }: { id?: number; slug?: string; href?: string; title: string; status: string; detail?: string }) {
  const label = <><div className={styles.rowCopy}><strong>{title}</strong>{detail && <small>{detail}</small>}</div><span className={styles.status}>{status}</span></>;
  if (href || id || slug) return <Link className={styles.row} href={href ?? `/item/${slug ?? `hosted-${id}`}`}>{label}</Link>;
  return <article className={styles.row}>{label}</article>;
}
