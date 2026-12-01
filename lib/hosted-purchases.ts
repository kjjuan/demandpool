import * as db from "@/lib/db";
import * as payments from "@/lib/payments";
import { clear } from "@/lib/clearing";
import { acceptingHolds, ensureHostedTables, getHosted, now, paymentCampaignId, type Hosted, type Quote } from "@/lib/hosted";
import { collectionPoints } from "@/lib/pickup";
import { supplier, MARGIN_BPS } from "@/lib/campaign";
import { eligibleAtFreeze } from "@/lib/hold-eligibility";
import { partnerAccountForSettlement } from "@/lib/settlement-partner";

type Purchase = {
  id: number; pi_id: string | null; campaign_id: number; buyer: string; max_cents: number; qty: number;
  status: string; captured_cents: number | null; charge_id: string | null; transfer_id: string | null;
  session_id: string | null; capture_before: number | null; pickup_id: string | null; is_real: boolean;
  payment_key: string | null;
};

export function validQuote(raw: unknown): raw is Quote {
  if (!raw || typeof raw !== "object") return false;
  const q = raw as Quote;
  if (typeof q.supplier !== "string" || !q.supplier.trim() || q.supplier.length > 150 ||
      !Number.isInteger(q.expires) || !Number.isInteger(q.capacity) || q.capacity < 1 || q.capacity > 100000 ||
      !Number.isInteger(q.retailCents) || q.retailCents < 0 || q.retailCents > 1000000 ||
      typeof q.seedDemo !== "boolean" || !Array.isArray(q.tiers) || !q.tiers.length || q.tiers.length > 8) return false;
  if (!q.tiers.every(t => t && Number.isInteger(t.moq) && t.moq > 0 && t.moq <= q.capacity &&
      Number.isInteger(t.priceCents) && t.priceCents >= 50 && t.priceCents <= 1000000)) return false;
  const ordered = [...q.tiers].sort((a, b) => a.moq - b.moq);
  return ordered.every((tier, i) => i === 0 || (tier.moq > ordered[i - 1].moq && tier.priceCents < ordered[i - 1].priceCents));
}

export async function activate(id: number, quote: Quote, deadline: number) {
  const current = now();
  if (!Number.isInteger(deadline) || deadline <= current || deadline > current + 48 * 3600 || quote.expires <= deadline) {
    throw new Error("Set a closing time within 48 hours and a quote expiry after closing.");
  }
  if (quote.seedDemo && (quote.capacity < 1000 || quote.tiers.length !== 2 ||
      !quote.tiers.some(t => t.priceCents === 500 && t.moq === 100) ||
      !quote.tiers.some(t => t.priceCents === 400 && t.moq === 1000))) {
    throw new Error("The demo fixture requires 100 units at S$5 and 1,000 at S$4, with stock for at least 1,000.");
  }
  const row = await db.one(`
    WITH activated AS (
      UPDATE hosted_campaigns SET phase = 'ACTIVE', quote = $2, deadline = $3
      WHERE id = $1 AND phase = 'SOURCING' RETURNING id
    ), seeded AS (
      INSERT INTO commitments (campaign_id, buyer, max_cents, qty, is_real, status, created_at)
      SELECT -activated.id, 'Simulated background demand', fixture.cap, fixture.qty, FALSE, 'HELD', $4
      FROM activated CROSS JOIN (VALUES (500, 100), (400, 898)) AS fixture(cap, qty) WHERE $5
    ), notified AS (
      INSERT INTO hosted_notifications (campaign_id, session_id, kind, message, created_at)
      SELECT activated.id, s.session_id, 'ACTIVE', 'Purchasing is open. Set your maximum price before the deadline.', $4
      FROM activated JOIN hosted_subscriptions s ON s.campaign_id = activated.id ON CONFLICT DO NOTHING
    )
    SELECT id FROM activated`, [id, JSON.stringify({ ...quote, recordedAt: current }), deadline, current, quote.seedDemo]);
  if (!row) throw new Error("Move the campaign to sourcing first.");
}

export async function startPurchase(item: Hosted, sessionId: string, name: string, email: string, maxCents: number, quantity: number, pickupId: string) {
  if (!acceptingHolds(item)) throw new Error("This campaign is closed for commitments.");
  const lowest = Math.min(...(item.quote?.tiers ?? []).map(t => t.priceCents));
  if (!Number.isInteger(maxCents) || maxCents < lowest || maxCents > 1000000 || !Number.isInteger(quantity) ||
      quantity < 1 || quantity > Math.min(100, item.quote?.capacity ?? 0) || maxCents * quantity > 99999999 ||
      !collectionPoints.some(point => point.id === pickupId)) throw new Error("Check your maximum price, quantity and collection location.");
  const keyIssue = payments.keyProblem();
  if (keyIssue) throw new Error(keyIssue);
  await freeAbandonedReservations(item.id);
  const pid = paymentCampaignId(item.id);
  const paymentKey = crypto.randomUUID();
  const purchase = await db.transaction(async tx => {
    const open = await tx.one("SELECT id, quote FROM hosted_campaigns WHERE id = $1 AND phase = 'ACTIVE' AND deadline > $2 FOR UPDATE", [item.id, now()]);
    if (!open) return null;
    const existing = await tx.one(`SELECT * FROM commitments WHERE campaign_id = $1 AND session_id = $2
      AND status IN ('PENDING','HELD','CAPTURED')`, [pid, sessionId]) as Purchase | null;
    if (existing) {
      if (existing.status === "PENDING" && !existing.payment_key) {
        return await tx.one("UPDATE commitments SET payment_key = $2 WHERE id = $1 RETURNING *", [existing.id, paymentKey]) as Purchase;
      }
      return existing;
    }
    const used = await tx.one(`SELECT COALESCE(SUM(qty),0)::int AS units FROM commitments
      WHERE campaign_id = $1 AND (status = 'PENDING' OR (status = 'HELD' AND (NOT is_real OR capture_before > $2)))`, [pid, now()]);
    if (Number(used?.units ?? 0) + quantity > Number(open.quote?.capacity ?? 0)) {
      throw new Error("This supplier offer has reached its available quantity.");
    }
    return await tx.one(`INSERT INTO commitments
      (campaign_id, session_id, buyer, max_cents, qty, pickup_id, is_real, status, created_at, payment_key)
      VALUES ($1,$2,$3,$4,$5,$6,TRUE,'PENDING',$7,$8) ON CONFLICT DO NOTHING RETURNING *`,
      [pid, sessionId, name, maxCents, quantity, pickupId, now(), paymentKey]) as Purchase | null;
  });
  if (!purchase || purchase.status !== "PENDING") throw new Error("This campaign is closed or you already have a commitment.");
  if (purchase.max_cents !== maxCents || purchase.qty !== quantity || purchase.pickup_id !== pickupId) throw new Error("Finish your pending authorisation using its original price and quantity.");

  const amountCents = maxCents * quantity;
  const hold = purchase.pi_id
    ? { piId: purchase.pi_id, clientSecret: payments.MOCK ? "" : (await payments.stripe().paymentIntents.retrieve(purchase.pi_id)).client_secret }
    : await payments.createHold(amountCents, pid, purchase.id, purchase.buyer, purchase.payment_key!);
  if (!purchase.pi_id) {
    const updated = await db.one(`
      UPDATE commitments SET pi_id = COALESCE(pi_id, $2) WHERE id = $1 AND status = 'PENDING' RETURNING pi_id`,
      [purchase.id, hold.piId]);
    if (!updated || updated.pi_id !== hold.piId) {
      if (payments.MOCK && updated) return { orderId: purchase.id, amountCents, mock: true, hold: true };
      if (!updated) await payments.cancel(hold.piId);
      throw new Error("This campaign has closed. The authorisation was released.");
    }
  }
  await db.run(`
    INSERT INTO demo_accounts (session_id, name, email, created_at) VALUES ($1,$2,$3,$4)
    ON CONFLICT (session_id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email`, [sessionId, name, email, now()]);
  return { orderId: purchase.id, amountCents, mock: payments.MOCK, hold: true, clientSecret: hold.clientSecret, publishableKey: payments.publishableKey() };
}

export async function syncPurchase(id: number, sessionId?: string, piId?: string) {
  await ensureHostedTables();
  const row = await db.one(`
    SELECT c.*, h.id AS hosted_id, h.phase, h.deadline FROM commitments c JOIN hosted_campaigns h ON h.id = -c.campaign_id
    WHERE c.id = $1 AND ($2::text IS NULL OR c.session_id = $2) AND ($3::text IS NULL OR c.pi_id = $3)
    `, [id, sessionId ?? null, piId ?? null]);
  if (!row?.pi_id) return null;
  if (row.status !== "PENDING" && row.status !== "HELD") return row.status as string;
  if (row.phase !== "ACTIVE" || Number(row.deadline) <= now()) return row.status as string;
  const auth = await payments.holdStatus(row.pi_id);
  if (auth.status === "canceled") {
    await db.move(row.pi_id, "CANCELLED");
    return "CANCELLED";
  }
  if (auth.status !== "requires_capture") return row.status as string;
  if (!auth.captureBefore || auth.captureBefore <= Number(row.deadline) ||
      (auth.amountCapturable !== null && auth.amountCapturable < row.max_cents * row.qty)) {
    await payments.cancel(row.pi_id);
    await db.move(row.pi_id, "CANCELLED");
    return "CANCELLED";
  }
  const confirmed = await db.one(`
    WITH open_campaign AS (
      SELECT id FROM hosted_campaigns WHERE id = $1 AND phase = 'ACTIVE' AND deadline > $2 FOR UPDATE
    )
    UPDATE commitments c SET status = 'HELD', charge_id = $4, capture_before = $5, error = NULL
    FROM open_campaign h WHERE c.campaign_id = -h.id AND c.pi_id = $3 AND c.status IN ('PENDING','HELD')
    RETURNING c.status`, [row.hosted_id, now(), row.pi_id, auth.chargeId, auth.captureBefore]);
  return (confirmed?.status ?? (await db.one("SELECT status FROM commitments WHERE id = $1", [id]))?.status) as string | null;
}

async function release(c: Purchase) {
  if (c.pi_id) {
    const payment = await payments.holdStatus(c.pi_id);
    if (payment.status === "succeeded") {
      const refundId = await payments.refund(c.pi_id);
      await db.run(`UPDATE commitments SET status = 'REFUNDED', refund_id = $2,
        captured_cents = $3, charge_id = $4 WHERE id = $1 AND status IN ('PENDING','HELD','FAILED','CAPTURE_FAILED')`,
      [c.id, refundId, payment.amountReceived, payment.chargeId]);
      return;
    }
    if (payment.status !== "canceled" && await payments.cancel(c.pi_id) !== "canceled") {
      throw new Error("Stripe has not released an authorisation.");
    }
  }
  await db.run("UPDATE commitments SET status = 'CANCELLED' WHERE id = $1 AND status IN ('PENDING','HELD','FAILED','CAPTURE_FAILED')", [c.id]);
}

async function refundCaptured(c: Purchase) {
  const refundId = c.pi_id ? await payments.refund(c.pi_id) : null;
  await db.run("UPDATE commitments SET status = 'REFUNDED', refund_id = $2 WHERE id = $1 AND status = 'CAPTURED'", [c.id, refundId]);
}

async function freeAbandonedReservations(id: number) {
  const stale = await db.all(`SELECT * FROM commitments
    WHERE campaign_id = $1 AND status = 'PENDING' AND created_at <= $2 ORDER BY id`,
  [paymentCampaignId(id), now() - 15 * 60]) as Purchase[];
  for (const bid of stale) {
    if (!payments.MOCK && bid.pi_id) {
      const auth = await payments.holdStatus(bid.pi_id);
      if (auth.status === "requires_capture" && await syncPurchase(bid.id, bid.session_id ?? undefined, bid.pi_id) === "HELD") {
        continue;
      }
    }
    await release(bid);
  }
}

async function purchases(id: number) {
  return await db.all("SELECT * FROM commitments WHERE campaign_id = $1 ORDER BY id", [paymentCampaignId(id)]) as Purchase[];
}

async function freezePrice(item: Hosted, token: string, bids: Purchase[]) {
  const valid = [];
  for (const bid of bids) {
    if (!bid.is_real && bid.status === "HELD") { valid.push(bid); continue; }
    if (!bid.pi_id || !["PENDING", "HELD"].includes(bid.status)) continue;
    const auth = await payments.holdStatus(bid.pi_id);
    if (eligibleAtFreeze(bid, auth, Math.min(Number(item.deadline), Number(item.frozen_at)), now(), payments.MOCK)) {
      const moved = await db.move(bid.pi_id, "HELD", { charge_id: auth.chargeId, capture_before: auth.captureBefore });
      if (moved || (await db.one("SELECT status FROM commitments WHERE id = $1", [bid.id]))?.status === "HELD") valid.push(bid);
    } else {
      await release(bid);
    }
  }
  const quote = item.quote;
  const result = clear(quote && quote.expires > now() ? quote.tiers : [],
    valid.map(bid => ({ maxCents: bid.max_cents, qty: bid.qty, authorizationValid: true })), quote?.capacity);
  let partnerAccount: string | null = null;
  if (result.priceCents !== null) {
    const partner = await supplier();
    const ready = partner?.account_id
      ? payments.MOCK || (await payments.supplierStatus(partner.account_id)).ready
      : false;
    partnerAccount = partnerAccountForSettlement(partner, ready);
  }
  const updated = await db.one(`
    UPDATE hosted_campaigns SET phase = 'EXECUTING', final_cents = $2, final_moq = $3,
      decision_at = $4, partner_account = $5 WHERE id = $1 AND execution_token = $6 RETURNING id`,
    [item.id, result.priceCents, result.moq, now(), partnerAccount, token]);
  if (!updated) throw new Error("Another operator is closing this campaign.");
}

async function captureBid(bid: Purchase, price: number) {
  const amount = price * bid.qty;
  if (!bid.is_real) {
    await db.run("UPDATE commitments SET status = 'CAPTURED', captured_cents = $2 WHERE id = $1 AND status = 'HELD'", [bid.id, amount]);
    return;
  }
  const pi = bid.pi_id!;
  const auth = await payments.holdStatus(pi);
  if (auth.status === "canceled" || (auth.status === "requires_capture" && (!auth.captureBefore || auth.captureBefore <= now()))) {
    await release(bid);
    return;
  }
  let chargeId = auth.chargeId;
  if (auth.status === "succeeded") {
    if (auth.amountReceived !== amount) throw new Error("A captured payment differs from the frozen price.");
  } else {
    try {
      const captured = await payments.capture(pi, amount);
      if (captured.status !== "succeeded") throw new Error("Stripe capture is still processing.");
      chargeId = captured.chargeId;
    } catch (error) {
      const latest = await payments.holdStatus(pi);
      if (latest.status === "canceled" || latest.status === "requires_payment_method") {
        await release(bid);
        return;
      }
      if (latest.status !== "succeeded" || latest.amountReceived !== amount) throw error;
      chargeId = latest.chargeId;
    }
  }
  await db.move(pi, "CAPTURED", { captured_cents: amount, charge_id: chargeId, error: null });
}

export async function executeHosted(id: number, early = false) {
  await ensureHostedTables();
  const token = crypto.randomUUID();
  const claim = await db.one(`
    UPDATE hosted_campaigns SET execution_token = $2, execution_until = $3 + 120, last_attempt_at = $3,
      frozen_at = COALESCE(frozen_at, $3),
      phase = CASE WHEN phase = 'ACTIVE' THEN 'CLEARING' ELSE phase END, error = NULL
    WHERE id = $1 AND (execution_until IS NULL OR execution_until < $3)
      AND ((phase = 'ACTIVE' AND (deadline <= $3 OR $4)) OR phase IN ('CLEARING','EXECUTING','PAYMENT_RECOVERY','PROCUREMENT'))
    RETURNING id`, [id, token, now(), early]);
  if (!claim) {
    const phase = (await getHosted(id))?.phase;
    if (phase === "CANCELLED" || phase === "FULFILLING" || phase === "COMPLETED") return phase;
    throw new Error("Closing is unavailable or already in progress.");
  }
  try {
    let item = (await getHosted(id))!;
    if (item.cancel_requested) {
      for (const bid of await purchases(id)) {
        if (["PENDING", "FAILED", "HELD", "CAPTURE_FAILED"].includes(bid.status)) await release(bid);
        if (bid.status === "CAPTURED") await refundCaptured(bid);
      }
      await db.run("UPDATE hosted_campaigns SET phase = 'CANCELLED', error = $2 WHERE id = $1 AND execution_token = $3",
        [id, "Campaign cancelled. Captures were refunded and outstanding holds released.", token]);
      return "CANCELLED";
    }
    if (item.decision_at === null) {
      await freezePrice(item, token, await purchases(id));
      item = (await getHosted(id))!;
    }
    const price = item.final_cents;
    if (item.phase !== "PROCUREMENT") {
      for (const bid of await purchases(id)) {
        if (!["PENDING", "FAILED", "HELD", "CAPTURE_FAILED"].includes(bid.status)) continue;
        if (bid.status === "HELD" && price !== null && bid.max_cents >= price) await captureBid(bid, price);
        else await release(bid);
      }
      const settlement = await db.transaction(async tx => {
        const locked = await tx.one("SELECT id, cancel_requested FROM hosted_campaigns WHERE id = $1 AND execution_token = $2 FOR UPDATE", [id, token]);
        if (!locked) throw new Error("Another operator is closing this campaign.");
        const captured = await tx.all("SELECT * FROM commitments WHERE campaign_id = $1 AND status = 'CAPTURED'", [paymentCampaignId(id)]) as Purchase[];
        const units = captured.reduce((sum, bid) => sum + bid.qty, 0);
        const mismatch = price !== null && captured.some(bid => bid.captured_cents !== price * bid.qty);
        const reason = locked.cancel_requested ? "Campaign cancellation requested. Refunds issued." :
          price === null ? "No achievable supplier tier. Holds released." :
          !item.quote || item.quote.expires <= now() ? "Supplier quote expired. Refunds issued." :
          mismatch ? "Captured amount did not match the group price. Refunds issued." :
          units < (item.final_moq ?? 0) ? "Capture shortfall. Refunds issued." : null;
        if (reason) {
          await tx.run(`UPDATE hosted_campaigns SET cancel_requested = TRUE, phase = 'PAYMENT_RECOVERY',
            final_units = $2, error = $3 WHERE id = $1 AND execution_token = $4`, [id, units, reason, token]);
          return { proceed: false, reason };
        }
        await tx.run("UPDATE hosted_campaigns SET phase = 'PROCUREMENT', final_units = $2 WHERE id = $1 AND execution_token = $3", [id, units, token]);
        return { proceed: true, reason: null };
      });
      if (!settlement.proceed) {
        for (const bid of await purchases(id)) if (bid.status === "CAPTURED") await refundCaptured(bid);
        await db.run("UPDATE hosted_campaigns SET phase = 'CANCELLED', error = $2 WHERE id = $1 AND execution_token = $3",
          [id, settlement.reason, token]);
        return "CANCELLED";
      }
    }

    const ready = item.partner_account
      ? payments.MOCK || (await payments.supplierStatus(item.partner_account)).ready
      : false;
    const destination = partnerAccountForSettlement(item.partner_account ? { account_id: item.partner_account } : null, ready);
    for (const bid of await purchases(id)) {
      if (!bid.is_real || bid.status !== "CAPTURED" || bid.transfer_id) continue;
      const gross = bid.captured_cents!;
      const rate = Number.isFinite(MARGIN_BPS) ? Math.max(0, Math.min(9999, MARGIN_BPS)) : 500;
      const margin = Math.round(gross * rate / 10000);
      if (margin >= gross) continue;
      const transfer = await payments.transfer(gross - margin, destination, bid.charge_id!, paymentCampaignId(id));
      await db.run("UPDATE commitments SET transfer_id = $2, transfer_cents = $3, margin_cents = $4 WHERE id = $1", [bid.id, transfer, gross - margin, margin]);
    }
    await db.run("UPDATE hosted_campaigns SET phase = 'FULFILLING' WHERE id = $1 AND execution_token = $2", [id, token]);
    return "FULFILLING";
  } catch (error) {
    await db.run(`UPDATE hosted_campaigns SET phase = CASE WHEN phase = 'PROCUREMENT' THEN phase ELSE 'PAYMENT_RECOVERY' END,
      error = $3 WHERE id = $1 AND execution_token = $2`, [id, token, error instanceof Error ? error.message.slice(0, 250) : "Execution failed. Retry."]);
    throw error;
  } finally {
    await db.run("UPDATE hosted_campaigns SET execution_token = NULL, execution_until = NULL WHERE id = $1 AND execution_token = $2", [id, token]);
  }
}
