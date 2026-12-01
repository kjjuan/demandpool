"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { sgd } from "@/lib/campaign-catalog";
import { interestTarget, phaseLabel } from "@/lib/hosted-display";
import type { Hosted } from "@/lib/hosted";
import type { ClearingResult } from "@/lib/clearing";
import { collectionPoints } from "@/lib/pickup";
import styles from "./platform.module.css";

type PlatformCampaign = Hosted & {
  due: boolean;
  progress: ClearingResult | null;
  settlement: { pickup_id: string; units: number; captured_cents: number; transferred_cents: number; transfers: string[] }[];
  paymentSummary: { participants: number; pending_count: number; held_count: number; captured_count: number;
    failed_count: number; released_count: number; refunded_count: number; authorised_cents: number;
    captured_cents: number; refunded_cents: number; retained_cents: number; transferred_cents: number };
};
type Partner = { account_id: string; ready: boolean; status_detail: string };

const working = ["CLEARING", "EXECUTING", "PAYMENT_RECOVERY", "PROCUREMENT"];

export default function PlatformPage() {
  const [key, setKey] = useState("");
  const [requests, setRequests] = useState<PlatformCampaign[]>([]);
  const [partner, setPartner] = useState<Partner | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [demoClose, setDemoClose] = useState(false);
  const [marginBps, setMarginBps] = useState(500);

  async function request(url: string, method: string, payload?: object) {
    const response = await fetch(url, { method, headers: { "x-demo-admin-key": key, "Content-Type": "application/json" },
      body: payload ? JSON.stringify(payload) : undefined, cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Platform action failed.");
    return result;
  }

  async function refresh() {
    const result = await request("/api/platform/hosted", "GET");
    setRequests(result.campaigns);
    setPartner(result.supplier);
    setMarginBps(Number.isFinite(result.margin_bps) ? result.margin_bps : 500);
    setLoaded(true);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try { await action(); }
    catch (error) {
      setMessage(error instanceof Error ? error.message : "Platform action failed.");
      if (loaded) await refresh().catch(() => {});
    } finally { setBusy(false); }
  }

  const change = (id: number, action: string, data: object = {}) => run(async () => {
    const result = await request("/api/platform/hosted", "PATCH", { id, action, ...data });
    await refresh();
    if (result.phase) setMessage(phaseLabel(result.phase));
  });

  const pendingCount = requests.filter(item => item.status === "SUBMITTED").length;
  return <div className={styles.page}><header className={styles.header}><div>
    <Link href="/" className={styles.brand}>collective<span>.</span></Link><nav><Link href="/campaign" target="_blank" rel="noopener noreferrer">Public site ↗</Link><span>Platform</span></nav>
  </div></header><main className={styles.main}>
    {!loaded ? <div className={styles.access}><h1>Platform access</h1><form onSubmit={event => { event.preventDefault(); void run(refresh); }}>
      <label>Access code<input type="password" value={key} onChange={event => setKey(event.target.value)} autoComplete="off" required /></label>
      <button type="submit" disabled={busy}>{busy ? "Opening…" : "Open campaign queue"}</button>
    </form>{message && <p className={styles.message} role="alert">{message}</p>}</div> : <>
      <div className={styles.heading}><h1>Campaigns</h1><span>{pendingCount} pending review</span></div>
      {message && <p className={styles.message} role="status">{message}</p>}
      <div className={styles.operatingBar}><button type="button" onClick={() => run(refresh)} disabled={busy}>Refresh</button>
        <button type="button" disabled={busy} onClick={() => run(async () => {
          await request("/api/platform/hosted", "PATCH", { action: "seed-discovery" });
          await refresh();
          setMessage("Sample discovery campaign is available.");
        })}>Load sample campaign</button>
        <label><input type="checkbox" checked={demoClose} onChange={event => setDemoClose(event.target.checked)} /> Allow early close for rehearsal</label></div>
      {requests.map(item => <CampaignCard key={item.id} item={item} busy={busy} demoClose={demoClose} marginBps={marginBps}
        change={(action, data) => { void change(item.id, action, data); }} />)}
      {!requests.length && <p className={styles.empty}>No product requests yet.</p>}
      <section className={`${styles.card} ${styles.setupCard}`}>
        <h2>Connected partner</h2><p>{partner ? partner.status_detail : "Connect a supplier or distribution partner to demonstrate transfers."}</p>
        <div className={styles.actions}>
          <button disabled={busy} onClick={() => run(async () => {
            const result = await request("/api/onboard", "POST");
            const target = new URL(result.url);
            if (target.origin === window.location.origin) {
              await request("/api/supplier/check", "POST");
              await refresh();
            } else {
              window.location.assign(result.url);
            }
          })}>{partner ? "Resume onboarding" : "Connect partner"}</button>
          {partner && <button disabled={busy} onClick={() => run(async () => {
            await request("/api/supplier/check", "POST");
            await refresh();
          })}>Check partner status</button>}
          <button className={styles.decline} disabled={busy} onClick={() => run(async () => {
            await request("/api/setup/webhooks", "POST");
            setMessage("Stripe webhooks configured.");
          })}>Register webhooks</button>
        </div>
      </section>
      <section className={`${styles.card} ${styles.setupCard}`}>
        <h2>How money moves</h2>
        <p>The buyer pays with a card hold at their maximum price. At close, every winning buyer is captured at one uniform clearing price, and the unused part of the hold is released.</p>
        <p>The supplier earns a transfer from each captured charge, minus the platform margin ({(marginBps / 100).toFixed(marginBps % 100 ? 2 : 0)}% from PLATFORM_MARGIN_BPS).</p>
        <p>The platform is the merchant of record. It approves the campaign, sources the quote, clears the price, captures the holds, and routes the funds. Connected accounts are created with fees_collector=application, so Stripe fees are collected from the platform.</p>
        <p>Separate charges and transfers match that sequence: the platform holds the card, partially captures it later at a uniform price, then splits the captured charge. A destination charge would need the supplier and the amount when the hold is created.</p>
        <p>Payouts are Stripe Express automatic payouts to the supplier&apos;s bank, outside this app.</p>
        <p>This marketplace keeps the platform as merchant of record. The other Connect model is for businesses that accept payments from their own customers.</p>
      </section>
    </>}
  </main></div>;
}

function CampaignCard({ item, busy, demoClose, marginBps, change }: {
  item: PlatformCampaign; busy: boolean; demoClose: boolean; marginBps: number; change: (action: string, data?: object) => void;
}) {
  const [reason, setReason] = useState("");
  const open = item.phase === "ACTIVE";
  const label = item.status === "SUBMITTED" ? "Pending review" : item.status === "DECLINED" ? "Rejected" : phaseLabel(item.phase);
  const canClose = open && (demoClose || item.due);
  const unitCents = item.final_cents ?? item.progress?.priceCents ?? null;
  return <article className={styles.card}>
    <div className={styles.cardTop}><div><span className={styles.badge}>{label}</span>
      <h2>{item.title}{item.variant ? ` · ${item.variant}` : ""}</h2>
      <p>Submitted by {item.name} · {item.email}</p>{item.note && <p>{item.note}</p>}
      {item.status === "PUBLISHED" && <p>{item.subscribers} interested{item.phase === "GATHERING_INTEREST" ? ` · sourcing goal ${interestTarget}` : ""}</p>}
    </div>{item.source_url && <a href={item.source_url} target="_blank" rel="noopener noreferrer">Product listing ↗</a>}</div>
    {item.error && <p role="alert">{item.error}</p>}
    {item.rejection_reason && <p>{item.rejection_reason}</p>}
    {item.status === "PUBLISHED" && <Link href={`/item/hosted-${item.id}`} target="_blank" rel="noopener noreferrer">Public campaign ↗</Link>}
    {item.status === "SUBMITTED" && <div className={styles.cardBottom}><div className={styles.fields}><label>Rejection reason
      <input value={reason} onChange={event => setReason(event.target.value)} maxLength={300} placeholder="Reason for this decision" /></label></div>
      <div className={styles.actions}><button disabled={busy} onClick={() => change("approve")}>Approve and publish</button>
        <button className={styles.decline} disabled={busy || !reason.trim()} onClick={() => change("reject", { reason })}>Reject</button></div></div>}
    {item.phase === "GATHERING_INTEREST" && <div className={styles.cardBottom}><div className={styles.actions}>
      <button disabled={busy} onClick={() => change("source")}>Start sourcing</button>
      <button className={styles.decline} disabled={busy} onClick={() => change("cancel")}>Cancel campaign</button></div></div>}
    {item.phase === "SOURCING" && <QuoteForm busy={busy} activate={data => change("activate", data)} />}
    {open && <div className={styles.cardBottom}><div><p>Deadline {new Date(Number(item.deadline) * 1000).toLocaleString("en-SG", { timeZone: "Asia/Singapore" })} SGT</p>
      {item.progress?.tiers.map(tier => <p key={tier.moq}>{sgd(tier.priceCents)} · {tier.demand} / {tier.moq} eligible units{tier.met ? " · unlocked" : ""}</p>)}
      {item.quote?.seedDemo && <p>Includes 998 simulated background units.</p>}</div><div className={styles.actions}>
      <button disabled={busy || !canClose} onClick={() => change("close", { demo: demoClose })}>{demoClose ? "Close for rehearsal" : "Close campaign"}</button>
      <button className={styles.decline} disabled={busy} onClick={() => change("cancel")}>Cancel and release holds</button></div></div>}
    {item.phase && ["ACTIVE", ...working, "FULFILLING", "COMPLETED", "CANCELLED"].includes(item.phase) && <section className={styles.settlement}>
      <h3>Participant payments</h3>
      <p>{item.paymentSummary.participants} participants · {item.paymentSummary.pending_count} pending · {item.paymentSummary.held_count} held · {item.paymentSummary.captured_count} captured</p>
      <p>{sgd(item.paymentSummary.authorised_cents)} authorised · {sgd(item.paymentSummary.captured_cents)} gross captured · {sgd(item.paymentSummary.refunded_cents)} refunded</p>
      <p>{sgd(item.paymentSummary.retained_cents)} retained · {sgd(item.paymentSummary.transferred_cents)} transferred</p>
      {unitCents !== null && <p>{feeVersusMargin(unitCents, marginBps)}</p>}
      <p>{item.paymentSummary.released_count} holds released · {item.paymentSummary.failed_count} failed · {item.paymentSummary.refunded_count} refunded</p>
      {item.quote?.seedDemo && <p>Simulated background units are excluded from these payment totals.</p>}
    </section>}
    {item.phase && working.includes(item.phase) && <div className={styles.actions}><button disabled={busy} onClick={() => change("close")}>Retry settlement</button></div>}
    {["PROCUREMENT", "FULFILLING", "COMPLETED"].includes(item.phase ?? "") && <section className={styles.settlement}>
      <h3>Consolidated procurement</h3><p>{item.final_units} units at {sgd(item.final_cents ?? 0)} each · {item.quote?.supplier} · simulated supplier order</p>
      {item.settlement.map(row => <div key={row.pickup_id}><strong>{collectionPoints.find(point => point.id === row.pickup_id)?.name}</strong>
        <p>{row.units} participant units · captured {sgd(row.captured_cents)} · transferred {sgd(row.transferred_cents)}</p>
        {row.transfers.length > 0 && <p className={styles.transfer}>{row.transfers.join(" · ")}</p>}</div>)}
      {item.phase === "FULFILLING" && <div className={styles.actions}><button disabled={busy} onClick={() => change("fulfill")}>Mark collection complete</button></div>}
    </section>}
  </article>;
}

function feeVersusMargin(priceCents: number, marginBps: number) {
  const margin = Math.round(priceCents * marginBps / 10000);
  const fee = Math.round(priceCents * 34 / 1000) + 50;
  const percent = (marginBps / 100).toFixed(marginBps % 100 ? 2 : 0);
  return `At ${sgd(priceCents)} captured per item, the ${percent}% platform margin is ${sgd(margin)}. Estimated Stripe fee on an SG card is ${sgd(fee)} (3.4% + S$0.50).`;
}

function QuoteForm({ busy, activate }: { busy: boolean; activate: (data: object) => void }) {
  const [fixture, setFixture] = useState(false);
  const [tiers, setTiers] = useState([{ moq: "100", price: "5.00" }, { moq: "1000", price: "4.00" }]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const deadline = Math.floor(Date.now() / 1000) + Number(form.get("hours")) * 3600;
    activate({ deadline, quote: { supplier: form.get("supplier"), capacity: Number(form.get("capacity")),
      expires: deadline + Number(form.get("expiry")) * 3600, retailCents: Math.round(Number(form.get("retail")) * 100),
      seedDemo: fixture, tiers: tiers.map(tier => ({ moq: Number(tier.moq), priceCents: Math.round(Number(tier.price) * 100) })) } });
  }
  return <form className={styles.quote} onSubmit={submit}>
    <h3>Supplier quote</h3>
    <div className={styles.fields}><label>Supplier<input name="supplier" required defaultValue="Demo wholesale partner" /></label>
      <label>Available units<input name="capacity" type="number" min="1" max="100000" required defaultValue="1200" /></label>
      <label>Retail reference (S$)<input name="retail" type="number" min="0" max="10000" step="0.01" defaultValue="7.90" /></label>
      <label>Closes in hours<input name="hours" type="number" min="1" max="48" required defaultValue="24" /></label>
      <label>Quote expires (hours after close)<input name="expiry" type="number" min="1" max="168" required defaultValue="24" /></label></div>
    {tiers.map((tier, index) => <div className={styles.fields} key={index}>
      <label>Tier {index + 1} minimum units<input type="number" min="1" max="100000" required value={tier.moq}
        onChange={event => setTiers(current => current.map((row, i) => i === index ? { ...row, moq: event.target.value } : row))} /></label>
      <label>Price per item (S$)<input type="number" min=".50" max="10000" step=".01" required value={tier.price}
        onChange={event => setTiers(current => current.map((row, i) => i === index ? { ...row, price: event.target.value } : row))} /></label>
      {tiers.length > 1 && <button className={styles.tertiary} type="button" onClick={() => setTiers(current => current.filter((_, i) => i !== index))}>Remove tier</button>}
    </div>)}
    <button className={styles.tertiary} type="button" disabled={tiers.length >= 8} onClick={() => setTiers(current => [...current, { moq: "", price: "" }])}>Add price tier</button>
    <label className={styles.fixture}><input type="checkbox" checked={fixture} onChange={event => setFixture(event.target.checked)} /> Seed 998 simulated units for the demo</label>
    <div className={styles.actions}><button type="submit" disabled={busy}>Activate purchasing</button></div>
  </form>;
}
