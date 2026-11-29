import * as db from "@/lib/db";
import { validEmail, validSession } from "@/lib/demo-data";
import { acceptingHolds, ensureHostedTables, getHosted, knownProduct, now, productKey, publishedHosted, quoteProgress, safeProductUrl } from "@/lib/hosted";
import { body, fail, json } from "@/lib/http";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const sessionId = params.get("sessionId");
  try {
    if (params.has("productUrl")) {
      const source = safeProductUrl(params.get("productUrl"));
      if (!source) return fail("Enter an HTTPS product link.");
      const match = knownProduct(source);
      return json({ title: match?.retailListingTitle ?? match?.name ?? null });
    }
    if (params.has("campaignId")) {
      const item = await getHosted(Number(params.get("campaignId")));
      if (!item || item.status !== "PUBLISHED") return fail("Campaign not found.", 404);
      const valid = validSession(sessionId);
      const [progress, subscription, commitment] = await Promise.all([
        quoteProgress(item),
        valid ? db.one("SELECT 1 FROM hosted_subscriptions WHERE campaign_id = $1 AND session_id = $2", [item.id, sessionId]) : null,
        valid ? db.one(`SELECT id, status, max_cents, qty, pickup_id FROM commitments
          WHERE campaign_id = $1 AND session_id = $2 ORDER BY id DESC LIMIT 1`, [-item.id, sessionId]) : null,
      ]);
      return json({ subscribers: item.subscribers, progress, phase: item.phase, accepting: acceptingHolds(item), subscribed: Boolean(subscription), commitment,
        finalCents: item.final_cents, finalUnits: item.final_units,
        deadline: item.deadline ? Number(item.deadline) : null, retailCents: item.quote?.retailCents ?? 0,
        observedAt: item.quote?.recordedAt ?? null, simulated: item.quote?.seedDemo ?? false });
    }
    await ensureHostedTables();
    if (sessionId) {
      if (!validSession(sessionId)) return fail("Invalid session.");
      const [campaigns, subscriptions, commitments] = await Promise.all([
        db.all("SELECT id, title, status, phase, price_cents, target_buyers, rejection_reason, created_at FROM hosted_campaigns WHERE session_id = $1 ORDER BY created_at DESC", [sessionId]),
        db.all(`SELECT h.id, h.title, h.phase FROM hosted_subscriptions s JOIN hosted_campaigns h ON h.id = s.campaign_id
          WHERE s.session_id = $1 ORDER BY s.created_at DESC`, [sessionId]),
        db.all(`SELECT c.id, h.id AS campaign_id, h.title, h.phase, c.max_cents, c.qty, c.status, c.pickup_id,
          c.captured_cents FROM commitments c JOIN hosted_campaigns h ON h.id = -c.campaign_id
          WHERE c.session_id = $1 ORDER BY c.created_at DESC`, [sessionId]),
      ]);
      return json({ campaigns, subscriptions, commitments });
    }
    return json({ campaigns: await publishedHosted() });
  } catch (error) { return fail(error, 500); }
}

export async function POST(request: Request) {
  const data = await body(request);
  if (!validSession(data.sessionId)) return fail("Invalid session.");
  try {
    await ensureHostedTables();
    if (data.action === "subscribe") {
      const id = Number(data.id);
      const item = await getHosted(id);
      if (!item || !["GATHERING_INTEREST", "SOURCING", "ACTIVE"].includes(item.phase ?? "")) return fail("This campaign is closed.", 404);
      await db.run("INSERT INTO hosted_subscriptions (campaign_id, session_id, created_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [id, data.sessionId, now()]);
      return json({ subscribed: true });
    }

    const title = String(data.title ?? "").trim();
    const variant = String(data.variant ?? "").trim();
    const note = String(data.note ?? "").trim();
    const name = String(data.name ?? "").trim();
    const email = String(data.email ?? "").trim().toLowerCase();
    const sourceUrl = data.sourceUrl ? safeProductUrl(data.sourceUrl) : null;
    if ((data.sourceUrl && !sourceUrl) || title.length < 3 || title.length > 120 ||
        variant.length > 100 || note.length > 1000 || name.length < 2 || name.length > 80 || !validEmail(email)) {
      return fail("Check the product name, variant and your contact details.");
    }
    const key = productKey(sourceUrl, title, variant);
    const row = await db.one(`
      WITH created AS (
        INSERT INTO hosted_campaigns (session_id, name, email, title, source_url, variant, note, product_key, created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING id
      ), account AS (
        INSERT INTO demo_accounts (session_id, name, email, created_at)
        SELECT $1,$2,$3,$9 FROM created ON CONFLICT (session_id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email
      ) SELECT id FROM created`, [data.sessionId, name, email, title, sourceUrl ?? "", variant, note, key, now()]);
    if (row) return json({ id: row.id, status: "SUBMITTED" }, 201);
    const duplicate = await db.one("SELECT id, status FROM hosted_campaigns WHERE product_key = $1 AND status <> 'DECLINED'", [key]);
    if (duplicate?.status === "PUBLISHED") return json({ publicUrl: `/item/hosted-${duplicate.id}` });
    return fail("This product and variant are already in review.", 409);
  } catch (error) { return fail(error, 500); }
}
