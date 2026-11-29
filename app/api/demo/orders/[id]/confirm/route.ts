import { ensureDemoTables, validSession } from "@/lib/demo-data";
import { syncPurchase } from "@/lib/hosted-purchases";
import * as db from "@/lib/db";
import { body, fail, json } from "@/lib/http";
import * as payments from "@/lib/payments";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const data = await body(request);
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1 || !validSession(data.sessionId)) return fail("Invalid order.");
  try {
    if (data.hold === true) {
      const status = await syncPurchase(id, data.sessionId);
      if (!status) return fail("Commitment not found.", 404);
      if (!["HELD", "CAPTURED"].includes(status)) return fail("The card hold did not complete or was released.", 409);
      return json({ held: true, orderId: id });
    }
    await ensureDemoTables();
    const order = await db.one("SELECT id, status, payment_intent_id FROM demo_orders WHERE id = $1 AND session_id = $2", [id, data.sessionId]);
    if (!order) return fail("Order not found.", 404);
    if (order.status === "PAID") return json({ paid: true, orderId: id });
    if (order.status !== "PENDING") return fail("This order is not pending.");
    if (!payments.MOCK) {
      if (!order.payment_intent_id) return fail("Payment is not ready.");
      const intent = await payments.stripe().paymentIntents.retrieve(order.payment_intent_id);
      if (intent.status !== "succeeded" || intent.metadata.demo_order_id !== String(id)) return fail("Stripe has not confirmed this payment.");
    }
    await db.run("UPDATE demo_orders SET status = 'PAID' WHERE id = $1 AND status = 'PENDING'", [id]);
    return json({ paid: true, orderId: id });
  } catch (error) { return fail(error, 500); }
}
