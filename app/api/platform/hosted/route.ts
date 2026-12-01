import * as db from "@/lib/db";
import { ensureHostedTables, now, productKey, quoteProgress, safeProductUrl, type Hosted } from "@/lib/hosted";
import { activate, executeHosted, validQuote } from "@/lib/hosted-purchases";
import { platformAllowed } from "@/lib/platform-access";
import { body, fail, json } from "@/lib/http";
import { getCampaign } from "@/lib/campaign-catalog";
import { MARGIN_BPS, supplier } from "@/lib/campaign";

export const maxDuration = 60;

export async function GET(request: Request) {
  if (!platformAllowed(request)) return fail("Enter the platform demo access code.", 401);
  try {
    await ensureHostedTables();
    const items = await db.all(`
      SELECT h.*, (SELECT count(*)::integer FROM hosted_subscriptions s WHERE s.campaign_id = h.id) AS subscribers
      FROM hosted_campaigns h ORDER BY created_at DESC`) as Hosted[];
    const campaigns = await Promise.all(items.map(async item => {
      const [progress, settlement, paymentSummary] = await Promise.all([
        item.phase === "ACTIVE" ? quoteProgress(item) : null,
        item.decision_at ? db.all(`SELECT c.pickup_id, SUM(c.qty)::int AS units,
            COALESCE(SUM(c.captured_cents),0)::double precision AS captured_cents,
            COALESCE(SUM(c.transfer_cents),0)::double precision AS transferred_cents,
            array_remove(array_agg(c.transfer_id), NULL) AS transfers
          FROM commitments c WHERE c.campaign_id = $1 AND c.status = 'CAPTURED' AND c.is_real GROUP BY c.pickup_id`, [-item.id]) : [],
        db.one(`SELECT COUNT(*)::int AS participants,
            COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending_count,
            COUNT(*) FILTER (WHERE status = 'HELD')::int AS held_count,
            COUNT(*) FILTER (WHERE status = 'CAPTURED')::int AS captured_count,
            COUNT(*) FILTER (WHERE status IN ('FAILED','CAPTURE_FAILED'))::int AS failed_count,
            COUNT(*) FILTER (WHERE status = 'CANCELLED')::int AS released_count,
            COUNT(*) FILTER (WHERE status = 'REFUNDED')::int AS refunded_count,
            COALESCE(SUM(CASE WHEN capture_before IS NOT NULL THEN max_cents * qty ELSE 0 END),0)::double precision AS authorised_cents,
            COALESCE(SUM(captured_cents),0)::double precision AS captured_cents,
            COALESCE(SUM(CASE WHEN status = 'REFUNDED' THEN captured_cents ELSE 0 END),0)::double precision AS refunded_cents,
            COALESCE(SUM(CASE WHEN status = 'CAPTURED' THEN captured_cents ELSE 0 END),0)::double precision AS retained_cents,
            COALESCE(SUM(transfer_cents),0)::double precision AS transferred_cents
          FROM commitments WHERE campaign_id = $1 AND is_real`, [-item.id]),
      ]);
      return { ...item, progress, settlement, paymentSummary, due: item.phase === "ACTIVE" && Number(item.deadline) <= now() };
    }));
    return json({ campaigns, supplier: await supplier(), margin_bps: MARGIN_BPS });
  } catch (error) { return fail(error, 500); }
}

export async function PATCH(request: Request) {
  if (!platformAllowed(request)) return fail("Enter the platform demo access code.", 401);
  const data = await body(request);
  try {
    await ensureHostedTables();
    if (data.action === "seed-discovery") {
      const sample = getCampaign("wireless-mini-humidifier")!;
      const source = safeProductUrl(sample.retailUrl)!;
      const key = productKey(source, sample.name, "");
      const row = await db.one(`
        INSERT INTO hosted_campaigns (session_id, name, email, title, source_url, note, product_key, status, phase, demo_seeded, created_at, published_at)
        VALUES ('sample-discovery', 'Demo member', 'demo@example.com', $1, $2,
          'Looking for others who are interested in buying this humidifier together.', $3, 'PUBLISHED', 'GATHERING_INTEREST', TRUE, $4, $4)
        ON CONFLICT DO NOTHING RETURNING id`, [sample.name, source, key, now()]);
      const existing = row ?? await db.one("SELECT id, status FROM hosted_campaigns WHERE product_key = $1 AND status <> 'DECLINED'", [key]);
      if (!existing || existing.status === "SUBMITTED") return fail("A request for the sample product is already pending.", 409);
      return json({ id: existing.id });
    }
    const id = Number(data.id);
    if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) return fail("Invalid campaign.");
    let row;
    switch (data.action) {
      case "approve":
        row = await db.one(`
          WITH approved AS (
            UPDATE hosted_campaigns SET status = 'PUBLISHED', phase = 'GATHERING_INTEREST', published_at = $2
            WHERE id = $1 AND status = 'SUBMITTED' RETURNING id, session_id
          ), subscribed AS (
            INSERT INTO hosted_subscriptions SELECT id, session_id, $2 FROM approved ON CONFLICT DO NOTHING
          ), notified AS (
            INSERT INTO hosted_notifications (campaign_id, session_id, kind, message, created_at)
            SELECT id, session_id, 'APPROVED', 'Your campaign is approved. Share it to grow interest.', $2
            FROM approved ON CONFLICT DO NOTHING
          ) SELECT id FROM approved`, [id, now()]);
        break;
      case "reject": {
        const reason = String(data.reason ?? "").trim().slice(0, 300);
        if (!reason) return fail("Enter a rejection reason.");
        row = await db.one(`UPDATE hosted_campaigns SET status = 'DECLINED', rejection_reason = $2
          WHERE id = $1 AND status = 'SUBMITTED' RETURNING id`, [id, reason]);
        break;
      }
      case "source":
        row = await db.one("UPDATE hosted_campaigns SET phase = 'SOURCING' WHERE id = $1 AND phase = 'GATHERING_INTEREST' RETURNING id", [id]);
        break;
      case "activate":
        if (!validQuote(data.quote)) return fail("Enter valid tiers with higher minimum quantities and lower prices.");
        await activate(id, data.quote, Number(data.deadline));
        return json({ id, phase: "ACTIVE" });
      case "close":
        return json({ id, phase: await executeHosted(id, data.demo === true) });
      case "cancel":
        row = await db.one(`UPDATE hosted_campaigns SET phase = 'PAYMENT_RECOVERY', cancel_requested = TRUE,
          frozen_at = $2 WHERE id = $1 AND phase = 'ACTIVE' RETURNING id`, [id, now()]);
        if (row) return json({ id, phase: await executeHosted(id, true) });
        row = await db.one(`UPDATE hosted_campaigns SET phase = 'CANCELLED' WHERE id = $1
          AND phase IN ('GATHERING_INTEREST','SOURCING') RETURNING id`, [id]);
        break;
      case "fulfill":
        row = await db.one("UPDATE hosted_campaigns SET phase = 'COMPLETED' WHERE id = $1 AND phase = 'FULFILLING' RETURNING id", [id]);
        break;
      default:
        return fail("Invalid campaign action.");
    }
    return row ? json({ id }) : fail("This action is unavailable for the current campaign state.", 409);
  } catch (error) { return fail(error, 409); }
}
