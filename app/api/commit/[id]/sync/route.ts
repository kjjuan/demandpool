import * as db from "@/lib/db";
import { fail, json } from "@/lib/http";
import * as payments from "@/lib/payments";

const MAP: Record<string, string> = {
  requires_capture: "HELD",
  succeeded: "CAPTURED",
  canceled: "CANCELLED",
  requires_payment_method: "FAILED",
};

/** Pull the PaymentIntent from Stripe, in case the webhook is slow or missing. */
export async function POST(_req: Request, ctx: RouteContext<"/api/commit/[id]/sync">) {
  try {
    const { id } = await ctx.params;
    const c = await db.one("SELECT * FROM commitments WHERE id = $1", [Number(id)]);
    if (!c?.pi_id) return fail("Unknown commitment", 404);
    const st = await payments.holdStatus(c.pi_id);
    const next = MAP[st.status];
    if (next) await db.move(c.pi_id, next, { capture_before: st.captureBefore, charge_id: st.chargeId });
    return json({ status: st.status, capture_before: st.captureBefore });
  } catch (e) {
    return fail(e, 500);
  }
}
