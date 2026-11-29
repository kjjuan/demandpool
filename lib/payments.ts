/**
 * Thin wrapper around the Stripe calls DemandPool needs.
 *
 * - No STRIPE_SECRET_KEY        -> MOCK mode: every call is simulated.
 * - sk_test_ / rk_test_ keys    -> real Stripe test-mode calls.
 * - Anything else (live keys)   -> refuse.
 *
 * Every capture, cancel and transfer sends an idempotency key, so a retried
 * close can never capture or transfer twice.
 */
import Stripe from "stripe";

const SECRET = (process.env.STRIPE_SECRET_KEY || "").trim();
const PUBLISHABLE = (process.env.STRIPE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "").trim();
export const CONNECT_API = (process.env.CONNECT_API || "v2").trim().toLowerCase() === "v1" ? "v1" : "v2";
export const CURRENCY = "sgd";
export const MOCK = !SECRET;

export function keyProblem(): string | null {
  if (SECRET && !/^(sk|rk)_test_/.test(SECRET)) return "STRIPE_SECRET_KEY must be a TEST key (sk_test_...). Live keys are refused.";
  if (PUBLISHABLE && !PUBLISHABLE.startsWith("pk_test_")) return "STRIPE_PUBLISHABLE_KEY must be a pk_test_ key.";
  if (SECRET && !PUBLISHABLE) return "STRIPE_PUBLISHABLE_KEY is missing (needed for the Payment Element).";
  return null;
}

export const publishableKey = () => (keyProblem() ? "" : PUBLISHABLE);

let _stripe: Stripe | null = null;
export function stripe(): Stripe {
  const problem = keyProblem();
  if (problem) throw new Error(problem);
  if (!_stripe) _stripe = new Stripe(SECRET);
  return _stripe;
}

const mockId = (prefix: string) => `${prefix}_mock_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ------------------------------------------------------------------ suppliers

export async function createSupplier(email = "supplier@example.com", name = "Demo Supplier Pte Ltd"): Promise<string> {
  if (MOCK) return mockId("acct");
  if (CONNECT_API === "v1") {
    const acct = await stripe().accounts.create({
      country: "SG",
      email,
      controller: {
        stripe_dashboard: { type: "express" },
        fees: { payer: "application" },
        losses: { payments: "application" },
      },
      // SG domestic accounts generally need card_payments alongside transfers
      capabilities: { transfers: { requested: true }, card_payments: { requested: true } },
      business_profile: { name },
    });
    return acct.id;
  }
  const acct = await stripe().v2.core.accounts.create({
    contact_email: email,
    display_name: name,
    dashboard: "express",
    identity: { country: "sg" },
    configuration: {
      recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } },
    },
    defaults: {
      currency: CURRENCY,
      responsibilities: { fees_collector: "application", losses_collector: "application" },
    },
    include: ["configuration.recipient", "requirements"],
  });
  return acct.id;
}

/** Single-use Stripe-hosted onboarding URL (expires within minutes). */
export async function onboardingLink(accountId: string, returnUrl: string, refreshUrl: string): Promise<string> {
  if (MOCK) return returnUrl;
  if (CONNECT_API === "v1") {
    const link = await stripe().accountLinks.create({
      account: accountId,
      type: "account_onboarding",
      return_url: returnUrl,
      refresh_url: refreshUrl,
    });
    return link.url;
  }
  const link = await stripe().v2.core.accountLinks.create({
    account: accountId,
    use_case: {
      type: "account_onboarding",
      // The pitch doc lists configurations: ["recipient"]; the current SDK has no
      // such field here and infers it from the account's configuration.
      account_onboarding: { return_url: returnUrl, refresh_url: refreshUrl },
    },
  });
  return link.url;
}

/** Re-fetch the account. Reaching return_url does NOT mean onboarding finished. */
export async function supplierStatus(accountId: string): Promise<{ ready: boolean; detail: string }> {
  if (MOCK) return { ready: true, detail: "mock: transfers active" };
  if (CONNECT_API === "v1") {
    const acct = await stripe().accounts.retrieve(accountId);
    const transfers = acct.capabilities?.transfers ?? "inactive";
    const due = acct.requirements?.currently_due?.length ?? 0;
    return { ready: transfers === "active", detail: `transfers=${transfers}${due ? `, ${due} requirement(s) due` : ""}` };
  }
  const acct = await stripe().v2.core.accounts.retrieve(accountId, {
    include: ["configuration.recipient", "requirements"],
  });
  const status = acct.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.status ?? "unknown";
  const due = (acct.requirements?.entries ?? []).filter((e) => e.minimum_deadline?.status === "currently_due").length;
  return { ready: status === "active", detail: `stripe_transfers=${status}${due ? `, ${due} requirement(s) due` : ""}` };
}

// ------------------------------------------------------------------ buyer holds

export async function createHold(amountCents: number, campaignId: number, commitmentId: number, buyer: string, paymentKey: string) {
  if (MOCK) {
    const id = mockId("pi");
    return { piId: id, clientSecret: `${id}_secret_mock` };
  }
  const pi = await stripe().paymentIntents.create(
    {
      amount: amountCents,
      currency: CURRENCY,
      capture_method: "manual",
      allowed_payment_method_types: ["card"], // manual capture is a card feature
      transfer_group: `campaign_${campaignId}`,
      description: `DemandPool hold, campaign ${campaignId}`,
      metadata: { campaign_id: String(campaignId), commitment_id: String(commitmentId), buyer },
    },
    { idempotencyKey: `hold:${paymentKey}` },
  );
  return { piId: pi.id, clientSecret: pi.client_secret as string };
}

export async function holdStatus(piId: string) {
  if (MOCK) {
    return { status: "requires_capture", chargeId: null as string | null, captureBefore: Math.floor(Date.now() / 1000) + 7 * 86400, amountCapturable: null, amountReceived: 0, chargeCreated: null };
  }
  const pi = await stripe().paymentIntents.retrieve(piId, { expand: ["latest_charge"] });
  const charge = pi.latest_charge;
  const ch = charge && typeof charge !== "string" ? charge : null;
  return {
    status: pi.status as string,
    chargeId: ch ? ch.id : (charge as string | null),
    captureBefore: ch?.payment_method_details?.card?.capture_before ?? null,
    amountCapturable: pi.amount_capturable,
    amountReceived: pi.amount_received,
    chargeCreated: ch?.created ?? null,
  };
}

/** Partial capture. Only ONE capture per PaymentIntent; Stripe releases the rest. */
export async function capture(piId: string, amountCents: number) {
  if (MOCK) return { status: "succeeded", chargeId: mockId("ch") };
  const pi = await stripe().paymentIntents.capture(
    piId,
    { amount_to_capture: amountCents },
    { idempotencyKey: `capture:${piId}` },
  );
  return { status: pi.status as string, chargeId: pi.latest_charge as string };
}

export async function cancel(piId: string) {
  if (MOCK) return "canceled";
  try {
    const pi = await stripe().paymentIntents.cancel(piId, {}, { idempotencyKey: `cancel:${piId}` });
    return pi.status;
  } catch (e) {
    if (errText(e).toLowerCase().includes("canceled")) return "canceled"; // already released / expired
    throw e;
  }
}

export async function refund(piId: string) {
  if (MOCK) return mockId("re");
  const result = await stripe().refunds.create({ payment_intent: piId }, { idempotencyKey: `shortfall-refund:${piId}` });
  if (result.status === "failed" || result.status === "canceled") throw new Error("Stripe refund failed.");
  return result.id;
}

/** Pay the supplier from one captured charge; inherits the charge's transfer_group. */
export async function transfer(amountCents: number, destination: string, chargeId: string, campaignId: number) {
  if (MOCK) return mockId("tr");
  const tr = await stripe().transfers.create(
    {
      amount: amountCents,
      currency: CURRENCY,
      destination,
      source_transaction: chargeId,
      metadata: { campaign_id: String(campaignId) },
    },
    { idempotencyKey: `transfer:${chargeId}` },
  );
  return tr.id;
}

// ------------------------------------------------------------------ webhooks

export const PLATFORM_EVENTS = [
  "payment_intent.amount_capturable_updated",
  "payment_intent.succeeded",
  "payment_intent.canceled",
  "payment_intent.payment_failed",
  "transfer.created",
] as const;

/** Create webhook endpoints pointing at this deployment. Returns signing secrets. */
export async function registerWebhooks(url: string) {
  const s = stripe();
  const platform = await s.webhookEndpoints.create({
    url,
    enabled_events: [...PLATFORM_EVENTS],
    description: "DemandPool platform events",
  });
  // account.updated for connected accounts arrives on a Connect endpoint.
  const connect = await s.webhookEndpoints.create({
    url,
    enabled_events: ["account.updated"],
    connect: true,
    description: "DemandPool connected-account events",
  });
  return [platform.secret as string, connect.secret as string];
}
