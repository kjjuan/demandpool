"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import SiteHeader from "@/app/components/SiteHeader";
import { getDemoSessionId } from "@/lib/demo-session";
import styles from "./start.module.css";

export default function StartForm({ initialUrl, initialName }: { initialUrl: string; initialName: string }) {
  const router = useRouter();
  const [sourceUrl, setSourceUrl] = useState(initialUrl);
  const [title, setTitle] = useState(initialName);
  const [variant, setVariant] = useState("");
  const [note, setNote] = useState("");
  const [lookup, setLookup] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const sessionId = getDemoSessionId();
    void fetch(`/api/demo/account?sessionId=${sessionId}`).then(response => response.json()).then(result => {
      if (result.account) { setName(result.account.name); setEmail(result.account.email); }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!initialUrl) return;
    let active = true;
    void fetch(`/api/hosted?productUrl=${encodeURIComponent(initialUrl)}`).then(response => response.json()).then(result => {
      if (active && result.title) setTitle(current => current || result.title);
    }).catch(() => {});
    return () => { active = false; };
  }, [initialUrl]);

  async function fillProduct() {
    setLookup("");
    if (!sourceUrl || title) return;
    try {
      const response = await fetch(`/api/hosted?productUrl=${encodeURIComponent(sourceUrl)}`);
      const result = await response.json();
      if (result.title) setTitle(current => current || result.title);
      else setLookup("Enter the product name and variant below.");
    } catch { setLookup("Enter the product details manually below."); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/hosted", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId: getDemoSessionId(), title, sourceUrl, name, email, variant, note }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not submit your link.");
      if (result.publicUrl) router.push(result.publicUrl);
      else setSubmitted(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not submit your link."); }
    finally { setBusy(false); }
  }

  return <div className={styles.page}><SiteHeader /><main className={styles.main}>
    {submitted ? <div className={styles.result}><div className={styles.check} aria-hidden="true">✓</div><span className={styles.eyebrow}>REQUEST RECEIVED</span><h1>Campaign request received.</h1><p>Your product is in review. Check its status in Activity.</p><div className={styles.resultActions}><Link href="/activity?view=Created" className={styles.primaryLink}>View your request</Link><Link href="/campaign">Browse open groups</Link></div></div> : <>
      <Link href="/" className={styles.back}>← Back</Link>
      <div className={styles.container}><span className={styles.eyebrow}>START A GROUP BUY</span><h1>Start a group buy.</h1><p className={styles.lead}>We’ll review the product and set up the group buy.</p>
        <form className={styles.form} onSubmit={submit}>
          <label>Product link (optional)<input value={sourceUrl} onChange={event => setSourceUrl(event.target.value)} onBlur={fillProduct} type="url" pattern="https://.*" placeholder="https://" /></label>
          {lookup && <p role="status">{lookup}</p>}
          <label>Product name<input value={title} onChange={event => setTitle(event.target.value)} minLength={3} maxLength={120} placeholder="What did you find?" required /></label>
          <label>Variant (optional)<input value={variant} onChange={event => setVariant(event.target.value)} maxLength={100} placeholder="Size, colour or model" /></label>
          <label>Description (optional)<input value={note} onChange={event => setNote(event.target.value)} maxLength={1000} /></label>
          <div className={styles.pair}><label>Your name<input value={name} onChange={event => setName(event.target.value)} autoComplete="name" minLength={2} maxLength={80} placeholder="Your name" required /></label><label>Email<input value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" type="email" placeholder="you@example.com" required /></label></div>
          {error && <p className={styles.error} role="alert">{error}</p>}
          <button type="submit" disabled={busy}>{busy ? "Submitting…" : "Submit for review"}</button>
        </form><p className={styles.foot}>Track your request in Activity. Singapore pickup only.</p>
      </div></>}
  </main></div>;
}
