/**
 * Stripe webhooks: verify signature, dedupe by event id, update commitment state.
 * Stripe events are the source of truth; db.move() refuses backwards transitions,
 * so late or out-of-order events can't undo a capture.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type Stripe from "stripe";
import { webhookSecrets } from "@/lib/campaign";
import { ensureDemoTables } from "@/lib/demo-data";
import * as db from "@/lib/db";
import { fail, json } from "@/lib/http";
import { stripe } from "@/lib/payments";

const $ = (c: number) => `$${(c / 100).toFixed(2)}`;

export async function POST(req: Request) {
  const raw = await req.text();
  const sig = req.headers.get("stripe-signature") || "";
  const secrets = await webhookSecrets();
  if (!secrets.length) return fail("No webhook signing secret configured");

  let event: Stripe.Event | null = null;
  for (const secret of secrets) {
    try {
      event = stripe().webhooks.constructEvent(raw, sig, secret);
      break;
    } catch {
      /* try the next secret */
    }
  }
  if (!event) return fail("bad signature");

  const fresh = await db.one(
    "INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING event_id",
    [event.id],
  );
  if (!fresh) return json({ ok: true, duplicate: true });

  const obj = event.data.object as any;
  switch (event.type) {
    case "payment_intent.amount_capturable_updated":
      if (await db.move(obj.id, "HELD", { error: null }))
        await db.log("webhook", `${event.type}: ${obj.id} HELD (${$(obj.amount_capturable)})`);
      break;
    case "payment_intent.succeeded":
      if (obj.metadata?.demo_order_id) {
        await ensureDemoTables();
        await db.run("UPDATE demo_orders SET status = 'PAID' WHERE id = $1 AND payment_intent_id = $2 AND status = 'PENDING'", [Number(obj.metadata.demo_order_id), obj.id]);
        break;
      }
      if (await db.move(obj.id, "CAPTURED", { charge_id: obj.latest_charge, captured_cents: obj.amount_received }))
        await db.log("webhook", `${event.type}: ${obj.id} CAPTURED`);
      break;
    case "payment_intent.canceled":
      if (obj.metadata?.demo_order_id) {
        await ensureDemoTables();
        await db.run("UPDATE demo_orders SET status = 'CANCELLED' WHERE id = $1 AND payment_intent_id = $2 AND status = 'PENDING'", [Number(obj.metadata.demo_order_id), obj.id]);
        break;
      }
      if (await db.move(obj.id, "CANCELLED"))
        await db.log("webhook", `${event.type}: ${obj.id} CANCELLED (${obj.cancellation_reason || "released"})`);
      break;
    case "payment_intent.payment_failed": {
      if (obj.metadata?.demo_order_id) {
        await ensureDemoTables();
        await db.run("UPDATE demo_orders SET status = 'FAILED' WHERE id = $1 AND payment_intent_id = $2 AND status = 'PENDING'", [Number(obj.metadata.demo_order_id), obj.id]);
        break;
      }
      const err = obj.last_payment_error?.message || "failed";
      if (await db.move(obj.id, "FAILED", { error: err })) await db.log("webhook", `${event.type}: ${obj.id} FAILED (${err})`);
      break;
    }
    case "transfer.created":
      await db.log("webhook", `${event.type}: ${obj.id} ${$(obj.amount)} -> ${obj.destination} (group ${obj.transfer_group})`);
      break;
    case "account.updated": {
      const sup = await db.one("SELECT id FROM suppliers WHERE account_id = $1", [obj.id]);
      if (sup) {
        const t = obj.capabilities?.transfers ?? "?";
        await db.run("UPDATE suppliers SET ready = $1, status_detail = $2 WHERE id = $3", [
          t === "active", `transfers=${t} (account.updated)`, sup.id,
        ]);
        await db.log("webhook", `${event.type}: ${obj.id} transfers=${t}`);
      }
      break;
    }
  }
  return json({ ok: true });
}
