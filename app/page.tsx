"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type State = any;

const money = (c: number | null | undefined) =>
  c == null ? "—" : "$" + (c / 100).toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function api(path: string, body?: unknown) {
  const r = await fetch(path, body === undefined ? { cache: "no-store" } : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

function IdLink({ id }: { id?: string | null }) {
  if (!id) return <>—</>;
  if (id.includes("_mock_")) return <span className="mono">{id}</span>;
  return (
    <a className="mono" href={`https://dashboard.stripe.com/test/search?query=${id}`} target="_blank" rel="noopener noreferrer">
      {id}
    </a>
  );
}

/* ---------------- animated clearing price ---------------- */
function Price({ cents }: { cents: number | null }) {
  const [shown, setShown] = useState<number | null>(cents);
  const [drop, setDrop] = useState(0);
  const prev = useRef<number | null>(cents);
  useEffect(() => {
    const from = prev.current;
    prev.current = cents;
    if (cents == null || from == null || from === cents) {
      setShown(cents);
      return;
    }
    if (cents < from) setDrop((d) => d + 1);
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 900);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(from + (cents - from) * e));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [cents]);
  if (shown == null) return <div className="price none">Not yet</div>;
  return (
    <div key={drop} className={`price ${drop ? "drop" : ""}`}>
      {money(shown)}
    </div>
  );
}

/* ---------------- Payment Element confirm step ---------------- */
function ConfirmHold({ amount, onDone }: { amount: number; onDone: (ok: boolean, text: string) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    if (!stripe || !elements) return;
    setBusy(true);
    const { error, paymentIntent } = await stripe.confirmPayment({ elements, redirect: "if_required" });
    setBusy(false);
    if (error) return onDone(false, error.message || "Card was declined");
    onDone(true, `Hold ${paymentIntent?.status === "requires_capture" ? "placed" : paymentIntent?.status}: ${paymentIntent?.id}. Not charged yet.`);
  };
  return (
    <div id="pay">
      <PaymentElement />
      <button className="btn primary" onClick={confirm} disabled={busy || !stripe}>
        {busy ? "Confirming…" : `Confirm hold for ${money(amount)}`}
      </button>
      <p className="muted small">Test card 4242 4242 4242 4242, any future date, any CVC. This places a hold; nothing is charged yet.</p>
    </div>
  );
}

/* ---------------- page ---------------- */
export default function Home() {
  const [st, setSt] = useState<State | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [joinMsg, setJoinMsg] = useState<[string, string]>(["", ""]);
  const [ctlMsg, setCtlMsg] = useState<[string, string]>(["", ""]);
  const [form, setForm] = useState({ buyer: "Presenter", max: "5.00", qty: "1" });
  const [pending, setPending] = useState<{ id: number; secret: string; amount: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const poll = useCallback(async () => {
    try {
      setSt(await api("/api/state"));
      setLoadErr("");
    } catch (e: any) {
      setLoadErr(e.message);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(poll, 0);
    const t = setInterval(poll, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [poll]);

  const pk: string | undefined = st?.publishable_key;
  const stripePromise = useMemo(() => (pk ? loadStripe(pk) : null), [pk]);

  if (!st) {
    return <main className="grid"><p className="muted">{loadErr ? `Could not load: ${loadErr}` : "Loading…"}</p></main>;
  }

  const camp = st.campaign;
  const clr = st.clearing;
  const open = camp.state === "OPEN";
  const shownPrice = camp.state === "SETTLED" || camp.state === "SHORTFALL" ? camp.clearing_cents : clr.price_cents;
  const next = [...clr.tiers]
    .filter((t: any) => !t.met)
    .sort((a: any, b: any) => b.price_cents - a.price_cents)
    .find((t: any) => clr.price_cents == null || t.price_cents < clr.price_cents);
  const sub =
    camp.state === "SETTLED" ? "Settled. Everyone paid this price."
    : camp.state === "CANCELLED" ? "No tier cleared. Every hold released."
    : next ? `${(next.moq - next.demand).toLocaleString()} more unit(s) at ${money(next.price_cents)}+ unlocks ${money(next.price_cents)}`
    : "Lowest tier unlocked.";

  const act = async (fn: () => Promise<string>) => {
    setBusy(true);
    try {
      setCtlMsg([await fn(), "ok"]);
    } catch (e: any) {
      setCtlMsg([e.message, "err"]);
    }
    setBusy(false);
    poll();
  };

  const join = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setJoinMsg(["Creating PaymentIntent…", ""]);
    try {
      const r = await api("/api/commit", form);
      if (r.mock) {
        setJoinMsg([`Hold placed (mock): ${r.pi_id}`, "ok"]);
      } else {
        setPending({ id: r.commitment_id, secret: r.client_secret, amount: Math.round(Number(form.max) * 100) * Number(form.qty) });
        setJoinMsg(["Enter the test card to place the hold.", ""]);
      }
      poll();
    } catch (e: any) {
      setJoinMsg([e.message, "err"]);
    }
  };

  const holdDone = async (ok: boolean, text: string) => {
    setJoinMsg([text, ok ? "ok" : "err"]);
    if (!ok || !pending) return;
    try {
      await api(`/api/commit/${pending.id}/sync`, {});
    } catch {
      /* webhook will catch up */
    }
    setPending(null);
    poll();
  };

  const sup = st.supplier;
  const s = st.settlement;
  const transfers = st.real.filter((c: any) => c.transfer_id);

  return (
    <>
      <header className="top">
        <div className="brand"><span className="logo">◐</span> DemandPool</div>
        <div className="chips">
          <span className={`chip ${st.mode === "mock" ? "chip-warn" : "chip-test"}`}>
            {st.mode === "mock" ? "MOCK MODE · no Stripe keys" : "STRIPE TEST MODE"}
          </span>
          <span className="chip">{st.db === "postgres" ? "Postgres" : "PGlite"}</span>
          <span className={`chip s-${camp.state}`}>{camp.state}</span>
        </div>
      </header>

      {st.key_problem && <div className="banner">{st.key_problem}</div>}
      {st.db === "pglite" && st.on_vercel && (
        <div className="banner">No DATABASE_URL: data lives in memory and can reset between requests. Connect Neon Postgres in Vercel → Storage.</div>
      )}
      {st.mode === "test" && !st.webhooks_configured && (
        <div className="banner info">
          Stripe webhooks aren&apos;t set up for this deployment. Holds still sync on confirm.
          <button className="btn ghost" disabled={busy} onClick={() => act(async () => {
            const r = await api("/api/setup/webhooks", {});
            return r.already ? "Webhooks already configured" : `Webhook endpoints created → ${r.url}`;
          })}>Register webhooks</button>
        </div>
      )}

      <main className="grid">
        {/* ============ Left: the market ============ */}
        <section className="card market">
          <div className="product">
            <div className="bottle" aria-hidden="true"><div className="cap" /><div className="body"><span>500ml</span></div></div>
            <div>
              <p className="eyebrow">
                Campaign #1 · closes{" "}
                {new Date(camp.deadline * 1000).toLocaleString("en-SG", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
              </p>
              <h1>500ml body lotion</h1>
              <p className="muted">Everyone pays one clearing price: the lowest tier that enough held demand can afford.</p>
            </div>
          </div>

          <div className="price-block">
            <div>
              <p className="eyebrow">Clearing price right now</p>
              <Price cents={shownPrice} />
              <p className="muted">{sub}</p>
            </div>
            <div className="meter-total">
              <p className="eyebrow">Held demand</p>
              <div><span className="big-num">{st.counts.units.toLocaleString()}</span> <span className="muted">units</span></div>
              <p className="muted">{st.counts.buyers.toLocaleString()} buyers · {st.counts.real_buyers} real holds</p>
            </div>
          </div>

          <div className="tiers">
            {clr.tiers.map((t: any) => {
              const isClr = t.met && t.price_cents === (camp.clearing_cents ?? clr.price_cents);
              return (
                <div key={t.price_cents} className={`tier ${t.met ? "met" : ""} ${isClr ? "clearing" : ""}`}>
                  <div className="tp">{money(t.price_cents)}</div>
                  <div>
                    <div className="bar"><div className="fill" style={{ width: `${Math.min(100, (t.demand / t.moq) * 100)}%` }} /></div>
                    <div className="muted small">MOQ {t.moq.toLocaleString()} units</div>
                  </div>
                  <div className="num">D = {t.demand.toLocaleString()} / {t.moq.toLocaleString()}</div>
                </div>
              );
            })}
          </div>
          <p className="footnote">
            D(p) = units held by buyers whose max ≥ p. A tier unlocks when D(p) ≥ its MOQ. Seeded buyers are database rows;
            only presenter holds are real Stripe PaymentIntents.
          </p>
        </section>

        {/* ============ Right: controls ============ */}
        <aside className="side">
          <section className="card">
            <h2><span className="step">1</span> Supplier</h2>
            {sup ? (
              <div>
                {sup.ready ? <span className="supplier-ok">✓ Supplier ready</span> : <span className="muted">Onboarding in progress</span>}
                <div className="small mono"><IdLink id={sup.account_id} /> · Accounts {sup.api_version}</div>
                <div className="small muted">{sup.status_detail}</div>
              </div>
            ) : <div className="muted">Not onboarded</div>}
            <div className="row">
              <button className="btn" disabled={busy} onClick={async () => {
                try { const { url } = await api("/api/onboard", {}); window.location.href = url; }
                catch (e: any) { setCtlMsg([e.message, "err"]); }
              }}>
                {!sup ? "Onboard supplier" : sup.ready ? "Open onboarding again" : "Continue onboarding"}
              </button>
              {sup && st.mode === "test" && (
                <button className="btn ghost" disabled={busy} onClick={() => act(async () => (await api("/api/supplier/check", {})).detail)}>
                  Re-check status
                </button>
              )}
            </div>
          </section>

          <section className="card">
            <h2><span className="step">2</span> Join as a buyer</h2>
            <form className="join" onSubmit={join}>
              <label>Name <input value={form.buyer} maxLength={40} onChange={(e) => setForm({ ...form, buyer: e.target.value })} /></label>
              <label>Max price (SGD)
                <input type="number" step="0.05" min="4" value={form.max} onChange={(e) => setForm({ ...form, max: e.target.value })} />
              </label>
              <label>Qty <input type="number" min="1" max="10" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} /></label>
              <button className="btn primary" type="submit" disabled={!open || !!pending}>Place hold</button>
            </form>
            {pending && stripePromise && (
              <Elements key={pending.secret} stripe={stripePromise} options={{ clientSecret: pending.secret, appearance: { theme: "stripe" } }}>
                <ConfirmHold amount={pending.amount} onDone={holdDone} />
              </Elements>
            )}
            <p className={`msg ${joinMsg[1]}`}>{joinMsg[0]}</p>
          </section>

          <section className="card">
            <h2><span className="step">3</span> Demo controls</h2>
            <div className="row wrap">
              <button className="btn" disabled={!open || busy} onClick={() => act(async () => { await api("/api/seed", { n: 10, cap_cents: 400 }); return "10 buyers joined at $4.00"; })}>
                +10 buyers at $4
              </button>
              <button className="btn danger" disabled={busy || !["OPEN", "CLEARING", "SHORTFALL"].includes(camp.state)}
                onClick={() => act(async () => `Campaign ${(await api("/api/close", {})).state}`)}>
                {busy ? "Working…" : "Close campaign"}
              </button>
            </div>
            <div className="row wrap">
              {(["demo", "noclear"] as const).map((sc) => (
                <button key={sc} className="btn ghost" disabled={busy} onClick={() => act(async () => {
                  await api("/api/reset", { scenario: sc });
                  setPending(null);
                  setJoinMsg(["", ""]);
                  return `Reset to '${sc}'`;
                })}>
                  {sc === "demo" ? "Reset: demo (990 buyers)" : "Reset: no tier clears"}
                </button>
              ))}
            </div>
            <p className={`msg ${ctlMsg[1]}`}>{ctlMsg[0]}</p>
          </section>
        </aside>

        {/* ============ Settlement ============ */}
        {camp.state === "CANCELLED" && (
          <section className="card settlement bad">
            <h2>Campaign cancelled</h2>
            <p>{camp.note}</p>
            <div className="flow"><span>holds placed</span><i>→</i><span>no tier met MOQ</span><i>→</i><span>PaymentIntents cancelled</span><i>→</i><span>$0 charged</span></div>
          </section>
        )}
        {camp.state === "CLEARING" && camp.note && (
          <section className="card settlement bad"><h2>Clearing…</h2><p>{camp.note}</p></section>
        )}
        {s && (
          <section className={`card settlement ${camp.state === "SETTLED" ? "good" : "bad"}`}>
            <h2>{camp.state === "SETTLED" ? "Settled" : "Shortfall"}: {s.units.toLocaleString()} units at {money(s.clearing_cents)}</h2>
            {camp.note && <p>{camp.note}</p>}
            <div className="flow">
              {["onboard", "hold", "clear", "capture", "transfer", "payout (Express Dashboard)"].map((x, i) => (
                <span key={x} style={{ display: "contents" }}>{i > 0 && <i>→</i>}<span>{x}</span></span>
              ))}
            </div>
            <div className="stats">
              <div className="stat"><span className="eyebrow">Clearing price</span><b>{money(s.clearing_cents)}</b></div>
              <div className="stat"><span className="eyebrow">Units sold</span><b>{s.units.toLocaleString()}</b><span className="small muted">{s.buyers.toLocaleString()} buyers</span></div>
              <div className="stat"><span className="eyebrow">Buyer surplus vs bids</span><b>{money(s.buyer_surplus_cents)}</b><span className="small muted">paid less than their max</span></div>
              <div className="stat"><span className="eyebrow">Saved vs top tier</span><b>{money(s.vs_top_tier_cents)}</b></div>
              <div className="stat"><span className="eyebrow">Platform margin ({st.margin_bps / 100}%)</span><b>{money(s.margin_cents_projected)}</b><span className="small muted">real charges: {money(s.real_margin_cents)}</span></div>
              <div className="stat"><span className="eyebrow">Supplier gets</span><b>{money(s.gross_cents - s.margin_cents_projected)}</b><span className="small muted">gross {money(s.gross_cents)}</span></div>
            </div>
            {transfers.length > 0 && (
              <p className="small" style={{ marginTop: 14 }}>
                <b>Transfers</b> (transfer_group <code>campaign_{camp.id}</code>):{" "}
                {transfers.map((c: any, i: number) => <span key={c.id}>{i > 0 && " · "}<IdLink id={c.transfer_id} /></span>)}
              </p>
            )}
          </section>
        )}

        {/* ============ Real holds + log ============ */}
        <section className="card holds">
          <h2>Real Stripe holds</h2>
          <table>
            <thead><tr><th>Buyer</th><th>Max × qty</th><th>Status</th><th>PaymentIntent</th><th>Captured</th><th>Transfer</th></tr></thead>
            <tbody>
              {st.real.length === 0 ? (
                <tr><td colSpan={6} className="muted">No real holds yet. Join as a buyer above.</td></tr>
              ) : st.real.map((c: any) => (
                <tr key={c.id}>
                  <td>{c.buyer}{c.error && <div className="small" style={{ color: "var(--warn)" }}>{c.error}</div>}</td>
                  <td>{money(c.max_cents)} × {c.qty}</td>
                  <td>
                    <span className={`pill ${c.status}`}>{c.status}</span>
                    {c.capture_before && c.status === "HELD" && (
                      <div className="small muted">capture before {new Date(Number(c.capture_before) * 1000).toLocaleDateString("en-SG", { day: "numeric", month: "short" })}</div>
                    )}
                  </td>
                  <td><IdLink id={c.pi_id} /></td>
                  <td>
                    {c.captured_cents != null ? (
                      <>{money(c.captured_cents)}{c.captured_cents < c.max_cents * c.qty && <div className="small muted">{money(c.max_cents * c.qty - c.captured_cents)} released</div>}</>
                    ) : "—"}
                  </td>
                  <td>{c.transfer_id ? <><IdLink id={c.transfer_id} /><div className="small muted">{money(c.transfer_cents)} net</div></> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="card log">
          <h2>Money trail</h2>
          <ol className="events">
            {st.events.map((e: any, i: number) => (
              <li key={i}>
                <span className="t">{new Date(e.ts * 1000).toLocaleTimeString("en-SG", { hour12: false })}</span>
                <span className={`k ${e.kind}`}>{e.kind}</span>
                <span>{e.detail}</span>
              </li>
            ))}
          </ol>
        </section>
      </main>
    </>
  );
}
