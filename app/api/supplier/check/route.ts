import { platformAllowed } from "@/lib/platform-access";
import { supplier } from "@/lib/campaign";
import * as db from "@/lib/db";
import { fail, json } from "@/lib/http";
import * as payments from "@/lib/payments";

export async function POST(req: Request) {
  if (!platformAllowed(req)) return fail("Platform access required.", 401);
  try {
    const sup = await supplier();
    if (!sup) return fail("No supplier yet");
    const { ready, detail } = await payments.supplierStatus(sup.account_id);
    await db.run("UPDATE suppliers SET ready = $1, status_detail = $2 WHERE id = $3", [ready, detail, sup.id]);
    return json({ ready, detail });
  } catch (e) {
    return fail(e, 500);
  }
}
