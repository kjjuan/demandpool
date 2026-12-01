/**
 * Stripe webhooks: verify signature, dedupe by event id, update commitment state.
 * Stripe events are the source of truth; db.move() refuses backwards transitions,
 * so late or out-of-order events can't undo a capture.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type Stripe from "stripe";
import { webhookSecrets } from "@/lib/campaign";
import { syncPurchase } from "@/lib/hosted-purchases";
import { ensureDemoTables } from "@/lib/demo-data";
import * as db from "@/lib/db";
import { fail, json } from "@/lib/http";
import { refund, stripe, supplierStatus } from "@/lib/payments";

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
  try {
    if (event.type === "payment_intent.amount_capturable_updated" && Number(obj.metadata?.campaign_id) < 0) {
      await syncPurchase(Number(obj.metadata.commitment_id), undefined, obj.id);
      return json({ ok: true });
    }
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
        if (Number(obj.metadata?.campaign_id) < 0) {
          const outcome = await db.transaction(async tx => {
            const bid = await tx.one(`SELECT c.id, c.qty, c.max_cents, c.status,
                h.phase, h.final_cents, h.decision_at, h.cancel_requested
              FROM commitments c JOIN hosted_campaigns h ON h.id = -c.campaign_id
              WHERE c.pi_id = $1 AND c.campaign_id = $2 FOR UPDATE OF h, c`,
            [obj.id, Number(obj.metadata.campaign_id)]);
            if (!bid) throw new Error("Captured hosted payment has no matching commitment.");
            const expected = Number(bid.final_cents) * Number(bid.qty);
            const canFinishExecution = ["EXECUTING", "PAYMENT_RECOVERY"].includes(bid.phase) &&
              ["PENDING", "HELD", "CAPTURE_FAILED", "CAPTURED"].includes(bid.status);
            const settledEarlier = ["PROCUREMENT", "FULFILLING", "COMPLETED"].includes(bid.phase) &&
              bid.status === "CAPTURED";
            const acceptingCapture = !bid.cancel_requested && bid.decision_at !== null &&
              bid.final_cents !== null && bid.max_cents >= bid.final_cents &&
              Number(obj.amount_received) === expected && (canFinishExecution || settledEarlier);
            if (!acceptingCapture) {
              await tx.run(`UPDATE commitments SET status = 'CAPTURE_FAILED', charge_id = $2,
                  captured_cents = $3 WHERE id = $1 AND status <> 'REFUNDED'`,
              [bid.id, obj.latest_charge, obj.amount_received]);
              return { refund: true, id: bid.id };
            }
            await tx.run(`UPDATE commitments SET status = 'CAPTURED', charge_id = $2,
                captured_cents = $3, error = NULL WHERE id = $1`,
            [bid.id, obj.latest_charge, obj.amount_received]);
            return { refund: false, id: bid.id };
          });
          if (outcome.refund) {
            const refundId = await refund(obj.id);
            await db.run(`UPDATE commitments SET status = 'REFUNDED', refund_id = $2,
                charge_id = $3, captured_cents = $4
              WHERE id = $1`, [outcome.id, refundId, obj.latest_charge, obj.amount_received]);
            await db.log("webhook", `${event.type}: ${obj.id} refunded unexpected capture`);
          } else {
            await db.log("webhook", `${event.type}: ${obj.id} CAPTURED`);
          }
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
          const { ready, detail } = await supplierStatus(obj.id);
          await db.run("UPDATE suppliers SET ready = $1, status_detail = $2 WHERE id = $3", [
            ready, `${detail} (account.updated)`, sup.id,
          ]);
          await db.log("webhook", `${event.type}: ${obj.id} ${detail}`);
        }
        break;
      }
    }
    return json({ ok: true });
  } catch (error) {
    await db.run("DELETE FROM processed_events WHERE event_id = $1", [event.id]);
    return fail(error, 500);
  }
}
