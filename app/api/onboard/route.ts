import { platformAllowed } from "@/lib/platform-access";
import { supplier } from "@/lib/campaign";
import * as db from "@/lib/db";
import { fail, json, origin } from "@/lib/http";
import * as payments from "@/lib/payments";

export async function POST(req: Request) {
  if (!platformAllowed(req)) return fail("Platform access required.", 401);
  try {
    let sup = await supplier();
    if (!sup) {
      const acct = await payments.createSupplier();
      await db.run(
        "INSERT INTO suppliers (account_id, api_version, ready, status_detail, created_at) VALUES ($1, $2, FALSE, 'onboarding started', $3)",
        [acct, payments.CONNECT_API, Date.now() / 1000],
      );
      await db.log("onboard", `Created connected account ${acct} (Accounts ${payments.CONNECT_API})`);
      sup = await supplier();
    }
    const base = origin(req);
    const url = await payments.onboardingLink(sup!.account_id, `${base}/api/onboard/return`, `${base}/api/onboard/refresh`);
    return json({ url });
  } catch (e) {
    await db.log("error", `Onboarding failed: ${e instanceof Error ? e.message : e}`).catch(() => {});
    return fail(e, 500);
  }
}
