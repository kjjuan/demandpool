import * as db from "@/lib/db";
import { validSession } from "@/lib/demo-data";
import { ensureHostedTables } from "@/lib/hosted";
import { fail, json } from "@/lib/http";
import { collectionPoints } from "@/lib/pickup";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const sessionId = new URL(request.url).searchParams.get("sessionId");
  if (!Number.isSafeInteger(id) || id < 1 || !validSession(sessionId)) return fail("Invalid order.");
  try {
    await ensureHostedTables();
    const row = await db.one(`SELECT c.id, c.qty, c.max_cents, c.captured_cents, c.pickup_id,
        h.id AS campaign_id, h.title, h.phase, h.final_cents, h.decision_at
      FROM commitments c JOIN hosted_campaigns h ON h.id = -c.campaign_id
      WHERE c.id = $1 AND c.session_id = $2 AND c.is_real AND c.status = 'CAPTURED'
        AND h.phase IN ('PROCUREMENT','FULFILLING','COMPLETED')`, [id, sessionId]);
    if (!row) return fail("Confirmed order not found.", 404);
    return json({ order: { ...row, pickup: collectionPoints.find(point => point.id === row.pickup_id) ?? null } });
  } catch (error) { return fail(error, 500); }
}
