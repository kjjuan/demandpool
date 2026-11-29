import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Stripe from "stripe";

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

const database = mkdtempSync(join(tmpdir(), "demandpool-webhooks-"));
process.env.PGLITE_DIR = database;
process.env.DATABASE_URL = "";
process.env.POSTGRES_URL = "";
// These random, local-only strings verify signatures; this test makes no Stripe API calls.
process.env.STRIPE_SECRET_KEY = `sk_test_${crypto.randomUUID().replaceAll("-", "")}`;
process.env.STRIPE_PUBLISHABLE_KEY = `pk_test_${crypto.randomUUID().replaceAll("-", "")}`;
process.env.STRIPE_WEBHOOK_SECRET = `whsec_${crypto.randomUUID().replaceAll("-", "")}`;

try {
  const db = await import("../lib/db.ts");
  const { ensureHostedTables } = await import("../lib/hosted.ts");
  const webhook = await import("../app/api/webhooks/route.ts");
  await ensureHostedTables();
  const campaign = await db.one(`INSERT INTO hosted_campaigns
    (session_id,name,email,title,source_url,created_at,status,phase,final_cents,decision_at)
    VALUES ('test','Test Buyer','test@example.com','Webhook test','',0,'PUBLISHED','EXECUTING',400,1) RETURNING id`);
  const ids = [];
  for (const [pi, status] of [["pi_webhook_success", "PENDING"], ["pi_webhook_cancel", "HELD"], ["pi_webhook_failure", "PENDING"]]) {
    const row = await db.one(`INSERT INTO commitments
      (campaign_id,session_id,buyer,max_cents,qty,is_real,status,pi_id,created_at)
      VALUES ($1,$2,'Test Buyer',500,1,TRUE,$3,$2,0) RETURNING id`,
      [-campaign.id, pi, status]);
    ids.push(row.id);
  }

  const signer = new Stripe(process.env.STRIPE_SECRET_KEY);
  async function deliver(id, type, pi, commitmentId, extra = {}) {
    const payload = JSON.stringify({ id, type, data: { object: {
      id: pi, metadata: { campaign_id: String(-campaign.id), commitment_id: String(commitmentId) }, ...extra,
    } } });
    const signature = signer.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
    const response = await webhook.POST(new Request("http://localhost/api/webhooks", {
      method: "POST", headers: { "stripe-signature": signature }, body: payload,
    }));
    if (response.status !== 200) throw new Error(`Webhook returned ${response.status}: ${await response.text()}`);
    return response.json();
  }

  await deliver("evt_success", "payment_intent.succeeded", "pi_webhook_success", ids[0],
    { amount_received: 400, latest_charge: "ch_webhook_success" });
  assert.deepEqual(await db.one("SELECT status,captured_cents,charge_id FROM commitments WHERE id = $1", [ids[0]]),
    { status: "CAPTURED", captured_cents: 400, charge_id: "ch_webhook_success" });
  assert.equal((await deliver("evt_success", "payment_intent.succeeded", "pi_webhook_success", ids[0],
    { amount_received: 400, latest_charge: "ch_webhook_success" })).duplicate, true);

  await deliver("evt_cancel", "payment_intent.canceled", "pi_webhook_cancel", ids[1],
    { cancellation_reason: "requested_by_customer" });
  assert.equal((await db.one("SELECT status FROM commitments WHERE id = $1", [ids[1]])).status, "CANCELLED");

  await deliver("evt_failure", "payment_intent.payment_failed", "pi_webhook_failure", ids[2],
    { last_payment_error: { message: "test decline" } });
  assert.deepEqual(await db.one("SELECT status,error FROM commitments WHERE id = $1", [ids[2]]),
    { status: "FAILED", error: "test decline" });
  console.log("Webhook smoke passed. Verified signed capture, cancellation, failure and duplicate delivery.");
} finally {
  rmSync(database, { recursive: true, force: true });
}
