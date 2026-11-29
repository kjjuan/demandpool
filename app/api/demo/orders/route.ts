import { ensureDemoTables, validEmail, validSession } from "@/lib/demo-data";
import { ensureHostedTables, getHosted } from "@/lib/hosted";
import { startPurchase } from "@/lib/hosted-purchases";
import * as db from "@/lib/db";
import { body, fail, json } from "@/lib/http";

export async function POST(request: Request) {
  const data = await body(request);
  const slug = String(data.slug ?? "");
  const match = /^hosted-(\d+)$/.exec(slug);
  const name = String(data.name ?? "").trim();
  const email = String(data.email ?? "").trim().toLowerCase();
  if (!match) return fail("Purchasing opens after a campaign has an approved supplier offer.", 409);
  if (!validSession(data.sessionId) || !validEmail(email) || name.length < 2 || name.length > 80) return fail("Check your name and email.");
  try {
    const item = await getHosted(Number(match[1]));
    if (!item || item.status !== "PUBLISHED" || item.phase !== "ACTIVE") return fail("This campaign is not open for commitments.", 409);
    return json(await startPurchase(item, data.sessionId, name, email,
      Number(data.maxCents), Number(data.quantity), String(data.pickupId)));
  } catch (error) { return fail(error, 409); }
}

export async function GET(request: Request) {
  const sessionId = new URL(request.url).searchParams.get("sessionId");
  if (!validSession(sessionId)) return fail("Invalid session.");
  try {
    await ensureDemoTables();
    await ensureHostedTables();
    return json({ orders: await db.all("SELECT o.id, o.slug, o.amount_cents, o.customer_name, o.address_line1, o.address_line2, o.city, o.postal_code, o.status, o.created_at, h.title AS hosted_title FROM demo_orders o LEFT JOIN hosted_campaigns h ON o.slug = 'hosted-' || h.id WHERE o.session_id = $1 AND o.status = 'PAID' ORDER BY o.created_at DESC", [sessionId]) });
  } catch (error) { return fail(error, 500); }
}
