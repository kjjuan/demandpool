import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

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

const database = mkdtempSync(join(tmpdir(), "demandpool-late-hold-"));
process.env.PGLITE_DIR = database;
process.env.DATABASE_URL = "";
process.env.POSTGRES_URL = "";
process.env.STRIPE_SECRET_KEY = "sk_test_local_stub";
process.env.STRIPE_PUBLISHABLE_KEY = "pk_test_local_stub";
process.env.DEMO_ADMIN_KEY = "local-late-hold-test";

try {
  const payments = await import("../lib/payments.ts");
  const hosted = await import("../app/api/hosted/route.ts");
  const platform = await import("../app/api/platform/hosted/route.ts");
  const orders = await import("../app/api/demo/orders/route.ts");
  const confirm = await import("../app/api/demo/orders/[id]/confirm/route.ts");
  const db = await import("../lib/db.ts");
  const stripe = payments.stripe();
  const intents = new Map();
  const captures = [];
  const now = () => Math.floor(Date.now() / 1000);

  // Stand-in Stripe responses exercise the real route and database transitions.
  stripe.paymentIntents.create = async ({ amount }) => {
    const id = `pi_local_${crypto.randomUUID().replaceAll("-", "")}`;
    intents.set(id, { id, amount, status: "requires_payment_method", amount_capturable: 0,
      amount_received: 0, client_secret: `${id}_secret`, latest_charge: null });
    return intents.get(id);
  };
  stripe.paymentIntents.retrieve = async id => {
    const intent = intents.get(id);
    assert.ok(intent, `Unknown test intent ${id}`);
    return { ...intent };
  };
  stripe.paymentIntents.capture = async (id, { amount_to_capture }) => {
    const intent = intents.get(id);
    assert.equal(intent.status, "requires_capture");
    assert.ok(amount_to_capture <= intent.amount_capturable);
    intent.status = "succeeded";
    intent.amount_received = amount_to_capture;
    intent.amount_capturable = 0;
    captures.push({ id, amount: amount_to_capture });
    return { ...intent, latest_charge: intent.latest_charge.id };
  };
  stripe.paymentIntents.cancel = async id => {
    const intent = intents.get(id);
    intent.status = "canceled";
    intent.amount_capturable = 0;
    return { ...intent };
  };
  stripe.v2 = { core: { accounts: { retrieve: async () => ({
    configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { status: "active" } } } } },
    requirements: { entries: [] },
  }) } } };
  stripe.transfers = { create: async () => ({ id: `tr_local_${crypto.randomUUID().replaceAll("-", "").slice(0, 14)}` }) };
  await db.run("INSERT INTO suppliers (account_id, api_version, ready, status_detail, created_at) VALUES ($1,'v2',TRUE,$2,$3)",
    ["acct_late_hold", "stub: transfers active", now()]);

  function request(method, payload) {
    return new Request("http://localhost/", { method,
      headers: { "Content-Type": "application/json", "x-demo-admin-key": process.env.DEMO_ADMIN_KEY },
      body: payload === undefined ? undefined : JSON.stringify(payload) });
  }
  async function expect(promise, status = 200) {
    const response = await promise;
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    return result;
  }
  const review = (id, action, extra = {}) => expect(platform.PATCH(request("PATCH", { id, action, ...extra })));
  async function campaign(title, tiers, capacity) {
    const sessionId = crypto.randomUUID();
    const created = await expect(hosted.POST(request("POST", {
      sessionId, name: "Test Buyer", email: "test@example.com", title, variant: "Standard", sourceUrl: "",
    })), 201);
    await review(created.id, "approve");
    await review(created.id, "source");
    const deadline = now() + 3600;
    await review(created.id, "activate", { deadline, quote: {
      supplier: "Local test supplier", expires: deadline + 3600, capacity,
      retailCents: 790, seedDemo: false, tiers,
    } });
    return created.id;
  }
  async function pending(campaignId, maxCents) {
    const sessionId = crypto.randomUUID();
    const checkout = await expect(orders.POST(request("POST", {
      slug: `hosted-${campaignId}`, sessionId, name: "Test Buyer", email: "test@example.com",
      pickupId: "west", maxCents, quantity: 1,
    })));
    assert.equal(checkout.mock, false);
    const { pi_id: piId } = await db.one("SELECT pi_id FROM commitments WHERE id = $1", [checkout.orderId]);
    return { ...checkout, sessionId, piId };
  }
  function authorise(purchase, chargeCreated = now()) {
    const intent = intents.get(purchase.piId);
    intent.status = "requires_capture";
    intent.amount_capturable = intent.amount;
    intent.latest_charge = { id: `ch_${purchase.piId}`, created: chargeCreated,
      payment_method_details: { card: { capture_before: now() + 7200 } } };
  }

  const firstCampaign = await campaign("Late callback group", [
    { priceCents: 500, moq: 1 }, { priceCents: 400, moq: 2 },
  ], 2);
  const first = await pending(firstCampaign, 500);
  const second = await pending(firstCampaign, 400);
  authorise(first);
  authorise(second);
  await expect(confirm.POST(request("POST", { sessionId: first.sessionId, hold: true }),
    { params: Promise.resolve({ id: String(first.orderId) }) }));
  assert.equal((await db.one("SELECT status FROM commitments WHERE id = $1", [second.orderId])).status, "PENDING");
  assert.equal((await review(firstCampaign, "close", { demo: true })).phase, "FULFILLING");
  assert.deepEqual(captures.map(c => c.amount), [400, 400]);
  assert.equal((await db.one("SELECT final_cents, final_units FROM hosted_campaigns WHERE id = $1", [firstCampaign])).final_cents, 400);
  assert.equal((await db.one("SELECT status FROM commitments WHERE id = $1", [second.orderId])).status, "CAPTURED");
  assert.equal((await review(firstCampaign, "close", { demo: true })).phase, "FULFILLING");
  assert.equal(captures.length, 2);

  const lateCampaign = await campaign("Post close hold", [{ priceCents: 500, moq: 1 }], 1);
  const late = await pending(lateCampaign, 500);
  authorise(late, now() + 60);
  assert.equal((await review(lateCampaign, "close", { demo: true })).phase, "CANCELLED");
  assert.equal(intents.get(late.piId).status, "canceled");
  assert.equal(captures.length, 2);

  console.log("Late-hold integration passed. Pre-close Stripe hold counted without callback; post-close hold released; both captured buyers paid the same lower price.");
} finally {
  rmSync(database, { recursive: true, force: true });
}
