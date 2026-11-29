import { CAMPAIGN_ID, TIERS, ensureCampaign } from "@/lib/campaign";
import * as db from "@/lib/db";
import { body, fail, json } from "@/lib/http";
import * as payments from "@/lib/payments";

export async function POST(req: Request) {
  const data = await body(req);
  try {
    const camp = await ensureCampaign();
    if (camp.state !== "OPEN") return fail("Campaign is not open");
    const maxCents = Math.round(Number(data.max) * 100);
    const qty = Math.trunc(Number(data.qty ?? 1));
    const buyer = String(data.buyer || "Presenter").trim().slice(0, 40) || "Presenter";
    const lowest = Math.min(...TIERS.map((t) => t.priceCents));
    if (!Number.isFinite(maxCents) || maxCents < lowest) return fail(`Max price must be at least $${(lowest / 100).toFixed(2)} (the lowest tier)`);
    if (maxCents > 10000) return fail("Max price looks too high for this product");
    if (!(qty >= 1 && qty <= 10)) return fail("Quantity must be 1-10");

    const row = await db.one(
      "INSERT INTO commitments (campaign_id, buyer, max_cents, qty, is_real, status, created_at) VALUES ($1, $2, $3, $4, TRUE, 'PENDING', $5) RETURNING id",
      [CAMPAIGN_ID, buyer, maxCents, qty, Date.now() / 1000],
    );
    const id = row!.id as number;
    let hold;
    try {
      hold = await payments.createHold(maxCents * qty, CAMPAIGN_ID, id, buyer, crypto.randomUUID());
    } catch (e) {
      await db.run("DELETE FROM commitments WHERE id = $1", [id]);
      return fail(`Could not create hold: ${e instanceof Error ? e.message : e}`, 500);
    }
    await db.run("UPDATE commitments SET pi_id = $1 WHERE id = $2", [hold.piId, id]);
    await db.log("hold", `${buyer}: PaymentIntent ${hold.piId} for $${((maxCents * qty) / 100).toFixed(2)} (manual capture)`);

    if (payments.MOCK) {
      // Simulate confirmation + the amount_capturable_updated webhook.
      const st = await payments.holdStatus(hold.piId);
      await db.move(hold.piId, "HELD", { capture_before: st.captureBefore });
      await db.log("webhook", `(mock) payment_intent.amount_capturable_updated: ${hold.piId} HELD`);
    }
    return json({ commitment_id: id, pi_id: hold.piId, client_secret: hold.clientSecret, mock: payments.MOCK });
  } catch (e) {
    return fail(e, 500);
  }
}
