import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

// This rehearsal makes real Stripe test-mode API calls. Refuse mock and live modes.
const secret = (process.env.STRIPE_SECRET_KEY || "").trim();
const publishable = (process.env.STRIPE_PUBLISHABLE_KEY || "").trim();
const partner = (process.env.STRIPE_TEST_PARTNER_ACCOUNT_ID || "").trim();
if (!/^(sk|rk)_test_/.test(secret) || !publishable.startsWith("pk_test_") ||
    !/^acct_[A-Za-z0-9]+$/.test(partner)) {
  console.error("Set STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY and STRIPE_TEST_PARTNER_ACCOUNT_ID to values from the same Stripe test environment.");
  process.exit(2);
}

const root = new URL("../", import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next/server") return next("next/server.js", context);
    if (specifier.startsWith("@/")) return next(new URL(specifier.slice(2) + ".ts", root).href, context);
    if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
      const candidate = new URL(specifier + ".ts", context.parentURL);
      if (existsSync(candidate)) return next(candidate.href, context);
    }
    return next(specifier, context);
  },
});

const database = mkdtempSync(join(tmpdir(), "demandpool-stripe-test-"));
process.env.PGLITE_DIR = database;
process.env.VERCEL = "";
process.env.DATABASE_URL = "";
process.env.POSTGRES_URL = "";
process.env.DEMO_ADMIN_KEY = crypto.randomUUID();
const createdIntents = [];

try {
  const hosted = await import("../app/api/hosted/route.ts");
  const platform = await import("../app/api/platform/hosted/route.ts");
  const orders = await import("../app/api/demo/orders/route.ts");
  const confirm = await import("../app/api/demo/orders/[id]/confirm/route.ts");
  const receipt = await import("../app/api/hosted/orders/[id]/route.ts");
  const payments = await import("../lib/payments.ts");
  const db = await import("../lib/db.ts");
  const stripe = payments.stripe();
  const readiness = await payments.supplierStatus(partner);
  assert.equal(readiness.ready, true, `Test partner needs active transfers: ${readiness.detail}`);
  await db.run("INSERT INTO suppliers (account_id, api_version, ready, status_detail, created_at) VALUES ($1,$2,TRUE,$3,$4)",
    [partner, payments.CONNECT_API, readiness.detail, Date.now() / 1000]);

  const runId = crypto.randomUUID().slice(0, 8);
  const sessions = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  const deadline = Math.floor(Date.now() / 1000) + 3600;
  function request(method, payload, path = "/") {
    return new Request(new URL(path, "http://localhost"), {
      method,
      headers: { "Content-Type": "application/json", "x-demo-admin-key": process.env.DEMO_ADMIN_KEY },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
  }
  async function expect(response, status = 200) {
    const result = await response;
    const body = await result.json();
    assert.equal(result.status, status, JSON.stringify(body));
    return body;
  }
  async function review(id, action, extra = {}) {
    return expect(platform.PATCH(request("PATCH", { id, action, ...extra })));
  }
  async function campaign(title, tiers, capacity) {
    const created = await expect(hosted.POST(request("POST", {
      sessionId: sessions[0], name: "Stripe Test Buyer", email: "test-buyer@example.com",
      title: `${title} ${runId}`, variant: "Rehearsal", sourceUrl: "", note: "Stripe test-mode rehearsal",
    })), 201);
    await review(created.id, "approve");
    await review(created.id, "source");
    await review(created.id, "activate", { deadline, quote: {
      supplier: "Stripe test partner", expires: deadline + 3600, capacity,
      retailCents: 790, seedDemo: false, tiers,
    } });
    return created.id;
  }
  async function hold(campaignId, sessionId, maxCents, pickupId, sync = true) {
    const checkout = await expect(orders.POST(request("POST", {
      slug: `hosted-${campaignId}`, sessionId, name: "Stripe Test Buyer",
      email: "test-buyer@example.com", maxCents, quantity: 1, pickupId,
    })));
    assert.equal(checkout.mock, false);
    assert.equal(checkout.amountCents, maxCents);
    const row = await db.one("SELECT pi_id, payment_key FROM commitments WHERE id = $1", [checkout.orderId]);
    assert.ok(row?.pi_id && row?.payment_key);
    createdIntents.push(row.pi_id);
    const authorized = await stripe.paymentIntents.confirm(row.pi_id, { payment_method: "pm_card_visa" });
    assert.equal(authorized.status, "requires_capture", `Authorization ${row.pi_id}: ${authorized.status}`);
    if (sync) await expect(confirm.POST(request("POST", { sessionId, hold: true }),
      { params: Promise.resolve({ id: String(checkout.orderId) }) }));
    return { orderId: checkout.orderId, piId: row.pi_id };
  }

  const clearingId = await campaign("Tier clearing", [
    { moq: 1, priceCents: 500 }, { moq: 2, priceCents: 400 },
  ], 2);
  const first = await hold(clearingId, sessions[0], 500, "west");
  // Buyer B authorised at Stripe, but their browser callback was lost.
  const second = await hold(clearingId, sessions[1], 400, "north", false);
  assert.equal((await db.one("SELECT status FROM commitments WHERE id = $1", [second.orderId])).status, "PENDING");
  assert.equal((await review(clearingId, "close", { demo: true })).phase, "FULFILLING");
  const settled = await db.all("SELECT * FROM commitments WHERE campaign_id = $1 AND is_real ORDER BY id", [-clearingId]);
  assert.equal(settled.length, 2);
  for (const [index, bid] of settled.entries()) {
    assert.equal(bid.status, "CAPTURED");
    assert.equal(bid.captured_cents, 400);
    assert.equal(bid.transfer_cents + bid.margin_cents, 400);
    const pi = await stripe.paymentIntents.retrieve(bid.pi_id, { expand: ["latest_charge"] });
    assert.equal(pi.livemode, false);
    assert.equal(pi.status, "succeeded");
    assert.equal(pi.amount_received, 400);
    assert.equal(pi.amount, index === 0 ? 500 : 400);
    const transfer = await stripe.transfers.retrieve(bid.transfer_id);
    assert.equal(transfer.livemode, false);
    assert.equal(transfer.destination, partner);
    assert.equal(transfer.source_transaction, bid.charge_id);
    assert.equal(transfer.amount, bid.transfer_cents);
    const details = await expect(receipt.GET(request("GET", undefined, `/?sessionId=${sessions[index]}`),
      { params: Promise.resolve({ id: String(bid.id) }) }));
    assert.equal(details.order.captured_cents, 400);
  }
  const clearingState = (await expect(platform.GET(request("GET")))).campaigns.find(c => c.id === clearingId);
  assert.equal(clearingState.final_cents, 400);
  assert.equal(clearingState.final_units, 2);
  assert.equal(clearingState.paymentSummary.captured_cents, 800);

  const failedId = await campaign("Minimum not reached", [{ moq: 2, priceCents: 500 }], 2);
  const failed = await hold(failedId, sessions[2], 500, "east");
  assert.equal((await review(failedId, "close", { demo: true })).phase, "CANCELLED");
  const released = await stripe.paymentIntents.retrieve(failed.piId);
  assert.equal(released.status, "canceled");
  assert.equal(released.amount_received, 0);
  assert.equal((await db.one("SELECT status FROM commitments WHERE id = $1", [failed.orderId])).status, "CANCELLED");

  console.log(JSON.stringify({
    result: "Stripe test-mode rehearsal passed", partner, clearingCampaign: clearingId,
    authorized: [first.piId, second.piId], capturedCents: [400, 400],
    transfers: settled.map(bid => bid.transfer_id), released: failed.piId,
  }, null, 2));
} finally {
  // A failed rehearsal should not leave uncaptured test authorizations open.
  if (createdIntents.length) {
    const Stripe = (await import("stripe")).default;
    const cleanup = new Stripe(secret);
    for (const id of createdIntents) {
      try {
        const pi = await cleanup.paymentIntents.retrieve(id);
        if (pi.status === "requires_capture") await cleanup.paymentIntents.cancel(id);
      } catch (error) {
        console.error(`Could not release test authorization ${id}: ${error instanceof Error ? error.message : error}`);
      }
    }
  }
  rmSync(database, { recursive: true, force: true });
}
