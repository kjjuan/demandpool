import { platformAllowed } from "@/lib/platform-access";
import { webhookSecrets } from "@/lib/campaign";
import * as db from "@/lib/db";
import { fail, json, origin } from "@/lib/http";
import * as payments from "@/lib/payments";

/** One-click: create Stripe webhook endpoints for this deployment and store the signing secrets. */
export async function POST(req: Request) {
  if (!platformAllowed(req)) return fail("Platform access required.", 401);
  if (payments.MOCK) return fail("Mock mode: no Stripe keys configured");
  try {
    if ((await webhookSecrets()).length) return json({ ok: true, already: true });
    const url = `${origin(req)}/api/webhooks`;
    if (url.startsWith("http://")) return fail("Stripe needs a public https URL. Locally, use `stripe listen` instead.");
    const secrets = await payments.registerWebhooks(url);
    await db.setSetting("webhook_secrets", secrets.join(","));
    await db.log("webhook", `Registered Stripe webhook endpoints -> ${url}`);
    return json({ ok: true, url });
  } catch (e) {
    return fail(e, 500);
  }
}
