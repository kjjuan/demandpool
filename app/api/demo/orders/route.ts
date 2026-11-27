import { getCampaign } from "@/lib/campaign-catalog";
import { ensureDemoTables, validEmail, validSession } from "@/lib/demo-data";
import * as db from "@/lib/db";
import { body, fail, json } from "@/lib/http";
import * as payments from "@/lib/payments";

export async function POST(request: Request) {
  const data = await body(request);
  const campaign = getCampaign(String(data.slug));
  const address = data.address as Record<string, unknown> | undefined;
  const name = String(data.name ?? "").trim();
  const line1 = String(address?.line1 ?? "").trim();
  const line2 = String(address?.line2 ?? "").trim();
  const city = String(address?.city ?? "").trim();
  const postal = String(address?.postal ?? "").trim();
  if (!campaign || campaign.isReferenceOnly || campaign.lowTierCents >= campaign.retailCents) return fail("This item is not open for a demo group checkout.");
  if (!validSession(data.sessionId) || !validEmail(data.email) || name.length < 2 || name.length > 80 || line1.length < 5 || line1.length > 160 || line2.length > 160 || city.length < 2 || city.length > 80 || !/^\d{6}$/.test(postal)) return fail("Check your name, email and Singapore delivery address.");
  const keyIssue = payments.keyProblem();
  if (keyIssue) return fail(keyIssue, 503);
  try {
    await ensureDemoTables();
    const row = await db.one("INSERT INTO demo_orders (session_id, slug, amount_cents, customer_name, customer_email, address_line1, address_line2, city, postal_code, status, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'PENDING',$10) RETURNING id", [data.sessionId, campaign.slug, campaign.lowTierCents, name, data.email, line1, line2, city, postal, Date.now() / 1000]);
    const orderId = Number(row!.id);
    if (payments.MOCK) return json({ orderId, mock: true, amountCents: campaign.lowTierCents });
    try {
      const intent = await payments.stripe().paymentIntents.create({
        amount: campaign.lowTierCents,
        currency: payments.CURRENCY,
        allowed_payment_method_types: ["card"],
        receipt_email: data.email,
        description: `The Collective test group: ${campaign.name}`,
        metadata: { demo_order_id: String(orderId), campaign_slug: campaign.slug },
      }, { idempotencyKey: `demo-order:${orderId}` });
      await db.run("UPDATE demo_orders SET payment_intent_id = $1 WHERE id = $2", [intent.id, orderId]);
      return json({ orderId, mock: false, clientSecret: intent.client_secret, publishableKey: payments.publishableKey(), amountCents: campaign.lowTierCents });
    } catch (error) {
      await db.run("UPDATE demo_orders SET status = 'FAILED' WHERE id = $1", [orderId]);
      return fail(error, 500);
    }
  } catch (error) { return fail(error, 500); }
}

export async function GET(request: Request) {
  const sessionId = new URL(request.url).searchParams.get("sessionId");
  if (!validSession(sessionId)) return fail("Invalid session.");
  try {
    await ensureDemoTables();
    return json({ orders: await db.all("SELECT id, slug, amount_cents, customer_name, address_line1, address_line2, city, postal_code, status, created_at FROM demo_orders WHERE session_id = $1 AND status = 'PAID' ORDER BY created_at DESC", [sessionId]) });
  } catch (error) { return fail(error, 500); }
}
