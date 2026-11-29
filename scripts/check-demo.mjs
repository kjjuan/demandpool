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

const database = mkdtempSync(join(tmpdir(), "demandpool-demo-"));
process.env.PGLITE_DIR = database;
process.env.VERCEL = "";
process.env.DATABASE_URL = "";
process.env.POSTGRES_URL = "";
process.env.STRIPE_SECRET_KEY = "";
process.env.DEMO_ADMIN_KEY = "local-smoke-test";

try {
  const hosted = await import("../app/api/hosted/route.ts");
  const account = await import("../app/api/demo/account/route.ts");
  const notifications = await import("../app/api/hosted/notifications/route.ts");
  const orderDetails = await import("../app/api/hosted/orders/[id]/route.ts");
  const platform = await import("../app/api/platform/hosted/route.ts");
  const orders = await import("../app/api/demo/orders/route.ts");
  const confirm = await import("../app/api/demo/orders/[id]/confirm/route.ts");
  const onboard = await import("../app/api/onboard/route.ts");
  const closeDue = await import("../app/api/hosted/close-due/route.ts");
  const db = await import("../lib/db.ts");

  const firstSession = crypto.randomUUID();
  const secondSession = crypto.randomUUID();
  const deadline = Math.floor(Date.now() / 1000) + 3600;
  const quote = {
    expires: deadline + 3600, supplier: "Demo supplier", capacity: 1200, retailCents: 790, seedDemo: true,
    tiers: [{ priceCents: 500, moq: 100 }, { priceCents: 400, moq: 1000 }],
  };

  function request(method, payload, path = "/") {
    return new Request(new URL(path, "http://localhost"), {
      method, headers: { "Content-Type": "application/json", "x-demo-admin-key": process.env.DEMO_ADMIN_KEY },
      body: payload ? JSON.stringify(payload) : undefined,
    });
  }

  async function expect(response, status = 200) {
    const result = await response;
    const body = await result.json();
    assert.equal(result.status, status, JSON.stringify(body));
    return body;
  }

  function review(id, action, options = {}) {
    return expect(platform.PATCH(request("PATCH", { id, action, ...options })));
  }
  function item(id, sessionId = firstSession) {
    return expect(hosted.GET(request("GET", undefined, `/?campaignId=${id}&sessionId=${sessionId}`)));
  }
  function checkout(id, sessionId, maxCents, quantity = 1) {
    return orders.POST(request("POST", {
      slug: `hosted-${id}`, sessionId, name: "Demo Buyer", email: "buyer@example.com", pickupId: "west", maxCents, quantity,
    }));
  }
  function submit(title, sourceUrl, sessionId = firstSession) {
    return hosted.POST(request("POST", { sessionId, name: "Demo Buyer", email: "buyer@example.com", title, sourceUrl, variant: "Standard" }));
  }
  function authorise(orderId, sessionId) {
    return expect(confirm.POST(request("POST", { sessionId, hold: true }), { params: Promise.resolve({ id: String(orderId) }) }));
  }

  await expect(onboard.POST(request("POST")));
  const sample = await review(null, "seed-discovery");
  assert.equal((await review(null, "seed-discovery")).id, sample.id);
  const marketplace = (await expect(hosted.GET(request("GET")))).campaigns;
  assert.ok(marketplace.some(row => row.creator_kind === "PLATFORM" && row.phase === "ACTIVE" && row.demo_seeded));
  assert.ok(marketplace.some(row => row.creator_kind === "MEMBER" && row.phase === "SOURCING" && row.demo_seeded));
  assert.ok(marketplace.filter(row => row.demo_seeded).every(row => row.subscribers === 0));
  assert.equal((await expect(hosted.GET(request("GET")))).campaigns.length, marketplace.length);
  await expect(account.POST(request("POST", { sessionId: firstSession, name: "Demo Buyer", email: "buyer@example.com", pickupId: "north",
    addressLine1: "21 Demo Street", addressLine2: "#04-02", postalCode: "123456" })));
  const savedAccount = (await expect(account.GET(request("GET", undefined, `/?sessionId=${firstSession}`)))).account;
  assert.equal(savedAccount.pickup_id, "north");
  assert.equal(savedAccount.postal_code, "123456");
  await expect(account.POST(request("POST", { sessionId: firstSession, name: "Demo Buyer", email: "buyer@example.com", pickupId: "north",
    addressLine1: "21 Demo Street", postalCode: "12345" })), 400);
  await expect(orders.POST(request("POST", { slug: "xiaomi-smart-humidifier", sessionId: firstSession,
    name: "Demo Buyer", email: "buyer@example.com" })), 409);
  await expect(hosted.POST(request("POST", { action: "subscribe", id: sample.id, sessionId: firstSession })));
  assert.equal((await item(sample.id)).subscribers, 1);
  assert.equal((await item(sample.id)).progress.priceCents, null);
  await db.run("UPDATE hosted_campaigns SET price_cents = 400 WHERE id = $1", [sample.id]);
  assert.equal((await expect(hosted.GET(request("GET")))).campaigns.find(row => row.id === sample.id).price_cents, null);

  const { id } = await expect(submit("Demo kitchen scale", "https://example.com/scale"), 201);
  await expect(hosted.GET(request("GET", undefined, `/?campaignId=${id}`)), 404);
  await review(id, "approve");
  assert.equal((await item(id)).subscribers, 1);
  assert.equal((await expect(notifications.GET(request("GET", undefined, `/?sessionId=${firstSession}`)))).unread, 1);
  const duplicate = await expect(submit("Demo kitchen scale", "https://example.com/scale?utm_source=test#abc", secondSession));
  assert.equal(duplicate.publicUrl, `/item/hosted-${id}`);
  await expect(checkout(id, firstSession, 500), 409);
  await review(id, "source");
  await review(id, "activate", { deadline, quote });
  const buyerUpdates = await expect(notifications.GET(request("GET", undefined, `/?sessionId=${firstSession}`)));
  assert.equal(buyerUpdates.unread, 2);
  assert.equal(buyerUpdates.updates[0].kind, "ACTIVE");
  await expect(notifications.POST(request("POST", { sessionId: firstSession })));
  assert.equal((await expect(notifications.GET(request("GET", undefined, `/?sessionId=${firstSession}`)))).unread, 0);
  assert.equal((await item(id)).progress.priceCents, 500);
  await expect(hosted.POST(request("POST", { action: "subscribe", id, sessionId: secondSession })));
  assert.equal((await item(id)).progress.priceCents, 500);
  assert.equal((await item(id)).progress.tiers[1].demand, 998);

  const first = await expect(checkout(id, firstSession, 500));
  assert.equal((await expect(checkout(id, firstSession, 500))).orderId, first.orderId);
  const firstPaymentKey = (await db.one("SELECT payment_key FROM commitments WHERE id = $1", [first.orderId])).payment_key;
  assert.match(firstPaymentKey, /^[0-9a-f]{8}-[0-9a-f-]{27,}$/);
  assert.deepEqual((await item(id)).commitment, { id: first.orderId, status: "PENDING", max_cents: 500, qty: 1, pickup_id: "west" });
  assert.equal((await item(id)).progress.tiers[1].demand, 998);
  await authorise(first.orderId, firstSession);
  assert.equal((await item(id)).progress.tiers[1].demand, 999);
  const second = await expect(checkout(id, secondSession, 400));
  assert.notEqual((await db.one("SELECT payment_key FROM commitments WHERE id = $1", [second.orderId])).payment_key, firstPaymentKey);
  await authorise(second.orderId, secondSession);
  assert.equal((await item(id)).progress.priceCents, 400);
  assert.equal((await review(id, "close", { demo: true })).phase, "FULFILLING");
  assert.equal((await review(id, "close", { demo: true })).phase, "FULFILLING");
  const state = (await expect(platform.GET(request("GET")))).campaigns.find(row => row.id === id);
  assert.equal(state.final_units, 1000);
  assert.equal(state.settlement[0].units, 2);
  assert.equal(state.settlement[0].captured_cents, 800);
  assert.equal(state.settlement[0].transfers.length, 2);
  assert.equal(state.paymentSummary.participants, 2);
  assert.equal(state.paymentSummary.authorised_cents, 900);
  assert.equal(state.paymentSummary.captured_cents, 800);
  assert.equal(state.paymentSummary.refunded_count, 0);
  assert.equal((await item(id)).finalCents, 400);
  const receipt = await expect(orderDetails.GET(request("GET", undefined, `/?sessionId=${firstSession}`),
    { params: Promise.resolve({ id: String(first.orderId) }) }));
  assert.equal(receipt.order.captured_cents, 400);
  assert.equal(receipt.order.pickup.id, "west");
  await expect(orderDetails.GET(request("GET", undefined, `/?sessionId=${secondSession}`),
    { params: Promise.resolve({ id: String(first.orderId) }) }), 404);
  await review(id, "fulfill");
  assert.equal((await item(id)).phase, "COMPLETED");

  const { id: short } = await expect(submit("Demo manual request", ""), 201);
  await review(short, "approve");
  await review(short, "source");
  await review(short, "activate", { deadline, quote: { ...quote, seedDemo: false } });
  const third = await expect(checkout(short, firstSession, 500, 100));
  await authorise(third.orderId, firstSession);
  assert.equal((await item(short)).progress.priceCents, 500);
  await db.run("UPDATE commitments SET capture_before = 0 WHERE id = $1", [third.orderId]);
  await db.run("UPDATE hosted_campaigns SET deadline = 0 WHERE id = $1", [short]);
  assert.equal((await item(short)).progress.priceCents, null);
  const closing = await expect(closeDue.POST(request("POST")));
  assert.deepEqual(closing, { campaign: short, phase: "CANCELLED" });
  assert.equal((await item(short)).commitment.status, "CANCELLED");
  const failed = (await expect(platform.GET(request("GET")))).campaigns.find(row => row.id === short);
  assert.equal(failed.paymentSummary.captured_cents, 0);
  assert.equal(failed.paymentSummary.released_count, 1);

  const { id: stopped } = await expect(submit("Demo cancelled purchase", "https://example.com/cancelled"), 201);
  await review(stopped, "approve");
  await review(stopped, "source");
  await review(stopped, "activate", { deadline, quote: { ...quote, seedDemo: false } });
  const fourth = await expect(checkout(stopped, firstSession, 500));
  await authorise(fourth.orderId, firstSession);
  assert.equal((await review(stopped, "cancel")).phase, "CANCELLED");
  assert.equal((await item(stopped)).commitment.status, "CANCELLED");

  const { id: limited } = await expect(submit("Demo limited stock", "https://example.com/limited"), 201);
  await review(limited, "approve");
  await review(limited, "source");
  await review(limited, "activate", { deadline, quote: {
    ...quote, seedDemo: false, capacity: 2, tiers: [{ priceCents: 500, moq: 1 }],
  } });
  const limitedFirst = await expect(checkout(limited, firstSession, 500));
  const limitedSecond = await expect(checkout(limited, secondSession, 500));
  await expect(checkout(limited, crypto.randomUUID(), 500), 409);
  assert.equal((await expect(checkout(limited, firstSession, 500))).orderId, limitedFirst.orderId);
  await authorise(limitedFirst.orderId, firstSession);
  await authorise(limitedSecond.orderId, secondSession);
  await expect(checkout(limited, crypto.randomUUID(), 500), 409);

  const { id: racing } = await expect(submit("Demo one remaining unit", "https://example.com/last-unit"), 201);
  await review(racing, "approve");
  await review(racing, "source");
  await review(racing, "activate", { deadline, quote: {
    ...quote, seedDemo: false, capacity: 1, tiers: [{ priceCents: 500, moq: 1 }],
  } });
  const simultaneous = await Promise.all([
    checkout(racing, firstSession, 500), checkout(racing, secondSession, 500),
  ]);
  assert.deepEqual(simultaneous.map(response => response.status).sort(), [200, 409]);
  const abandoned = await db.one("SELECT id FROM commitments WHERE campaign_id = $1 AND status = 'PENDING'", [-racing]);
  await db.run("UPDATE commitments SET created_at = 0 WHERE id = $1", [abandoned.id]);
  await expect(checkout(racing, crypto.randomUUID(), 500));
  assert.equal((await db.one("SELECT status FROM commitments WHERE id = $1", [abandoned.id])).status, "CANCELLED");

  const { id: conditional } = await expect(submit("Demo conditional price", "https://example.com/conditional"), 201);
  await review(conditional, "approve");
  await review(conditional, "source");
  await review(conditional, "activate", { deadline, quote: {
    ...quote, seedDemo: false, capacity: 3,
    tiers: [{ priceCents: 500, moq: 1 }, { priceCents: 400, moq: 3 }],
  } });
  const highBid = await expect(checkout(conditional, firstSession, 500));
  const lowBid = await expect(checkout(conditional, secondSession, 400));
  await authorise(highBid.orderId, firstSession);
  await authorise(lowBid.orderId, secondSession);
  assert.equal((await item(conditional)).progress.priceCents, 500);
  assert.equal((await review(conditional, "close", { demo: true })).phase, "FULFILLING");
  assert.equal((await item(conditional, firstSession)).commitment.status, "CAPTURED");
  assert.equal((await item(conditional, secondSession)).commitment.status, "CANCELLED");
  const conditionalState = (await expect(platform.GET(request("GET")))).campaigns.find(row => row.id === conditional);
  assert.equal(conditionalState.paymentSummary.captured_cents, 500);
  assert.equal(conditionalState.paymentSummary.released_count, 1);

  const { id: unconfirmed } = await expect(submit("Demo unfinished checkout", "https://example.com/unconfirmed"), 201);
  await review(unconfirmed, "approve");
  await review(unconfirmed, "source");
  await review(unconfirmed, "activate", { deadline, quote: {
    ...quote, seedDemo: false, capacity: 1, tiers: [{ priceCents: 500, moq: 1 }],
  } });
  const unfinished = await expect(checkout(unconfirmed, firstSession, 500));
  assert.equal((await review(unconfirmed, "close", { demo: true })).phase, "CANCELLED");
  assert.equal((await item(unconfirmed)).commitment.status, "CANCELLED");
  assert.equal((await db.one("SELECT captured_cents FROM commitments WHERE id = $1", [unfinished.orderId])).captured_cents, null);

  const { id: mismatched } = await expect(submit("Demo capture mismatch", "https://example.com/mismatch"), 201);
  await review(mismatched, "approve");
  await review(mismatched, "source");
  await review(mismatched, "activate", { deadline, quote: {
    ...quote, seedDemo: false, capacity: 2,
    tiers: [{ priceCents: 500, moq: 1 }, { priceCents: 400, moq: 2 }],
  } });
  const mismatchHigh = await expect(checkout(mismatched, firstSession, 500));
  const mismatchLow = await expect(checkout(mismatched, secondSession, 400));
  await authorise(mismatchHigh.orderId, firstSession);
  await authorise(mismatchLow.orderId, secondSession);
  await db.run(`UPDATE hosted_campaigns SET phase = 'EXECUTING', final_cents = 400,
    final_moq = 2, decision_at = $2, frozen_at = $2 WHERE id = $1`, [mismatched, Math.floor(Date.now() / 1000)]);
  await db.run(`UPDATE commitments SET status = 'CAPTURED', captured_cents = 500,
    charge_id = 'ch_mock_wrong_amount' WHERE id = $1`, [mismatchHigh.orderId]);
  assert.equal((await review(mismatched, "close", { demo: true })).phase, "CANCELLED");
  assert.equal((await item(mismatched, firstSession)).commitment.status, "REFUNDED");
  assert.equal((await item(mismatched, secondSession)).commitment.status, "REFUNDED");
  const mismatchState = (await expect(platform.GET(request("GET")))).campaigns.find(row => row.id === mismatched);
  assert.equal(mismatchState.paymentSummary.refunded_cents, 900);
  assert.equal(mismatchState.paymentSummary.retained_cents, 0);

  console.log("Demo smoke passed. Verified discovery, approval, duplicate redirect, holds, S$4 clearing, capture, conditional release, transfer, buyer-specific receipts, expiry, stock limits, unfinished checkout exclusion, abandoned checkout recovery and mismatch refunds.");
} finally {
  rmSync(database, { recursive: true, force: true });
}
