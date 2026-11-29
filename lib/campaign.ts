/**
 * Campaign lifecycle: seed, reset, snapshot, close (capture / cancel / transfer).
 * States: OPEN -> CLEARING -> SETTLED | CANCELLED | SHORTFALL
 */
import { clear, type Tier } from "./clearing";
import { featuredItem } from "./campaign-display";
import * as db from "./db";
import * as payments from "./payments";

export const CAMPAIGN_ID = 1;
export const PRODUCT = featuredItem.name;
export const TIERS: Tier[] = [
  { priceCents: 1800, moq: 25 },
  { priceCents: 1500, moq: 50 },
  { priceCents: 1200, moq: 100 },
];
export const MARGIN_BPS = Number(process.env.PLATFORM_MARGIN_BPS || 500); // 5%
const CAMPAIGN_HOURS = 62; // well inside the ~7-day card-hold window

export const SCENARIOS: Record<string, [number, number][]> = {
  // 38 buyers clear $18. Twelve more at $15 unlock the next price tier.
  demo: [[1800, 25], [1500, 13]],
  // No tier reaches its MOQ, so every hold is released.
  noclear: [[1800, 12], [1500, 8]],
};

const COUNTED = "('HELD','CAPTURED','CAPTURE_FAILED')"; // statuses counted in D(p)
const FIRST = ["Wei", "Aisha", "Ravi", "Mei", "Hui", "Farah", "Jun", "Priya", "Ken", "Siti", "Darren", "Nur"];
const LAST = ["Tan", "Lim", "Ng", "Rahman", "Kumar", "Goh", "Wong", "Chua", "Lee", "Ismail"];
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const $ = (c: number) => `$${(c / 100).toFixed(2)}`;
const now = () => Date.now() / 1000;
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

async function seedRows(groups: [number, number][]) {
  const names: string[] = [];
  const caps: number[] = [];
  for (const [cap, n] of groups) {
    for (let i = 0; i < n; i++) {
      names.push(`${pick(FIRST)} ${pick(LAST)[0]}.`);
      caps.push(cap);
    }
  }
  if (!names.length) return 0;
  await db.run(
    `INSERT INTO commitments (campaign_id, buyer, max_cents, qty, is_real, status, created_at)
     SELECT $1, n, c, 1, FALSE, 'HELD', $4 FROM unnest($2::text[], $3::int[]) AS t(n, c)`,
    [CAMPAIGN_ID, names, caps, now()],
  );
  return names.length;
}

export async function reset(scenario = "demo") {
  // Release any real holds still outstanding so Stripe stays tidy.
  const open = await db.all(
    "SELECT pi_id FROM commitments WHERE campaign_id = 1 AND is_real AND pi_id IS NOT NULL AND status IN ('PENDING','HELD','FAILED','CAPTURE_FAILED')",
  );
  for (const c of open) {
    try {
      await payments.cancel(c.pi_id);
    } catch (e) {
      await db.log("error", `cancel on reset failed for ${c.pi_id}: ${msg(e)}`);
    }
  }
  await db.run("DELETE FROM commitments WHERE campaign_id = 1");
  await db.run("DELETE FROM tiers");
  await db.run("DELETE FROM campaigns");
  await db.run("DELETE FROM events");
  await db.run(
    "INSERT INTO campaigns (id, product, state, deadline, created_at) VALUES ($1, $2, 'OPEN', $3, $4)",
    [CAMPAIGN_ID, PRODUCT, now() + CAMPAIGN_HOURS * 3600, now()],
  );
  for (const t of TIERS) {
    await db.run("INSERT INTO tiers (campaign_id, price_cents, moq) VALUES ($1, $2, $3)", [CAMPAIGN_ID, t.priceCents, t.moq]);
  }
  const n = await seedRows(SCENARIOS[scenario]);
  await db.log("reset", `Scenario '${scenario}': ${n} seeded buyers loaded`);
}

export async function ensureCampaign() {
  const camp = await db.one("SELECT * FROM campaigns WHERE id = $1", [CAMPAIGN_ID]);
  if (camp) return camp;
  await reset("demo");
  return (await db.one("SELECT * FROM campaigns WHERE id = $1", [CAMPAIGN_ID]))!;
}

export async function seed(n = 10, capCents = 1500) {
  const camp = await ensureCampaign();
  if (camp.state !== "OPEN") throw new Error("Campaign is not open");
  const added = await seedRows([[capCents, Math.max(1, Math.min(n, 500))]]);
  await db.log("seed", `${added} seeded buyers joined at max ${$(capCents)}`);
  return added;
}

async function tiers(): Promise<Tier[]> {
  const rows = await db.all("SELECT price_cents, moq FROM tiers WHERE campaign_id = $1 ORDER BY price_cents DESC", [CAMPAIGN_ID]);
  return rows.map((r) => ({ priceCents: Number(r.price_cents), moq: Number(r.moq) }));
}

export async function currentClearing() {
  // Aggregate in SQL so 1,000+ seeded rows don't need to travel to the function.
  const rows = await db.all(
    `SELECT max_cents, SUM(qty)::int AS qty FROM commitments
     WHERE campaign_id = $1 AND status IN ${COUNTED} GROUP BY max_cents`,
    [CAMPAIGN_ID],
  );
  return clear(await tiers(), rows.map((r) => ({ maxCents: Number(r.max_cents), qty: Number(r.qty), authorizationValid: true })));
}

/** Latest supplier. In test mode, ignore fake accounts left over from mock-mode runs. */
export const supplier = () =>
  payments.MOCK
    ? db.one("SELECT * FROM suppliers ORDER BY id DESC LIMIT 1")
    : db.one("SELECT * FROM suppliers WHERE account_id NOT LIKE 'acct_mock_%' ORDER BY id DESC LIMIT 1");

export async function snapshot() {
  const camp = await ensureCampaign();
  const [result, real, counts, events, sup, dbKind, whSet] = await Promise.all([
    currentClearing(),
    db.all(
      `SELECT id, buyer, max_cents, qty, status, pi_id, charge_id, capture_before, captured_cents,
              margin_cents, transfer_cents, transfer_id, error
       FROM commitments WHERE campaign_id = $1 AND is_real ORDER BY id`,
      [CAMPAIGN_ID],
    ),
    db.one(
      `SELECT COUNT(*)::int AS buyers, COALESCE(SUM(qty),0)::int AS units,
              COALESCE(SUM(CASE WHEN is_real THEN 1 ELSE 0 END),0)::int AS real_buyers
       FROM commitments WHERE campaign_id = $1 AND status IN ${COUNTED}`,
      [CAMPAIGN_ID],
    ),
    db.all("SELECT ts, kind, detail FROM events ORDER BY id DESC LIMIT 25"),
    supplier(),
    db.dbKind(),
    webhookSecrets().then((s) => s.length > 0),
  ]);

  let settlement = null;
  if (camp.state === "SETTLED" || camp.state === "SHORTFALL") {
    const p = Number(camp.clearing_cents);
    const agg = await db.one(
      `SELECT COUNT(*)::int AS buyers, COALESCE(SUM(qty),0)::int AS units,
              COALESCE(SUM((max_cents - $2) * qty),0)::int AS surplus,
              COALESCE(SUM(CASE WHEN is_real THEN captured_cents ELSE 0 END),0)::int AS real_gross,
              COALESCE(SUM(CASE WHEN is_real THEN margin_cents ELSE 0 END),0)::int AS real_margin
       FROM commitments WHERE campaign_id = $1 AND status = 'CAPTURED'`,
      [CAMPAIGN_ID, p],
    );
    const gross = p * agg!.units;
    settlement = {
      clearing_cents: p,
      units: agg!.units,
      buyers: agg!.buyers,
      buyer_surplus_cents: agg!.surplus,
      vs_top_tier_cents: (TIERS[0].priceCents - p) * agg!.units,
      gross_cents: gross,
      margin_cents_projected: Math.round((gross * MARGIN_BPS) / 10000),
      real_gross_cents: agg!.real_gross,
      real_margin_cents: agg!.real_margin,
    };
  }

  return {
    mode: payments.MOCK ? "mock" : "test",
    key_problem: payments.keyProblem(),
    connect_api: payments.CONNECT_API,
    publishable_key: payments.publishableKey(),
    db: dbKind,
    on_vercel: Boolean(process.env.VERCEL),
    webhooks_configured: whSet,
    margin_bps: MARGIN_BPS,
    campaign: camp,
    clearing: {
      price_cents: result.priceCents,
      moq: result.moq,
      tiers: result.tiers.map((t) => ({ price_cents: t.priceCents, moq: t.moq, demand: t.demand, met: t.met })),
    },
    counts,
    real,
    supplier: sup,
    events,
    settlement,
  };
}

export async function webhookSecrets(): Promise<string[]> {
  const fromEnv = (process.env.STRIPE_WEBHOOK_SECRET || "").split(",").map((s) => s.trim()).filter(Boolean);
  const stored = (await db.getSetting("webhook_secrets"))?.split(",").filter(Boolean) ?? [];
  return [...fromEnv, ...stored];
}

// ------------------------------------------------------------------ close

/**
 * Freeze -> clear -> capture/cancel real holds -> re-check MOQ -> transfer.
 * Safe to re-run: idempotency keys on every Stripe write, captured rows are
 * skipped, and transfers only go out where transfer_id IS NULL.
 */
export async function close(): Promise<string> {
  const camp = await ensureCampaign();
  if (camp.state === "SETTLED" || camp.state === "CANCELLED") return camp.state;
  const sup = await supplier();
  if (!sup?.account_id) throw new Error("Onboard the supplier before closing the campaign");
  if (!sup.ready && !payments.MOCK) {
    await db.log("warn", `Supplier not fully onboarded (${sup.status_detail}); transfers may fail`);
  }

  // 1. Freeze
  await db.run("UPDATE campaigns SET state = 'CLEARING' WHERE id = $1", [CAMPAIGN_ID]);
  await db.log("close", "Campaign frozen (CLEARING)");

  // 2. Clear once more on frozen demand
  const result = await currentClearing();
  const price = result.priceCents;

  if (price === null) {
    const open = await db.all(
      "SELECT pi_id FROM commitments WHERE campaign_id = $1 AND is_real AND status IN ('PENDING','HELD','FAILED','CAPTURE_FAILED')",
      [CAMPAIGN_ID],
    );
    for (const c of open) await release(c.pi_id, "no tier cleared");
    await db.run("UPDATE commitments SET status = 'CANCELLED' WHERE campaign_id = $1 AND NOT is_real", [CAMPAIGN_ID]);
    await db.run("UPDATE campaigns SET state = 'CANCELLED', note = $2 WHERE id = $1", [
      CAMPAIGN_ID,
      "No tier reached its MOQ. Every hold released, nobody charged.",
    ]);
    await db.log("cancelled", "No tier cleared: all holds released");
    return "CANCELLED";
  }
  const moq = result.moq!;
  await db.log("clear", `Clearing price ${$(price)} (MOQ ${moq})`);

  // 3. Real holds: capture at the clearing price, or release if max is below it.
  const real = await db.all(
    "SELECT * FROM commitments WHERE campaign_id = $1 AND is_real AND status IN ('HELD','CAPTURE_FAILED','PENDING','FAILED') ORDER BY id",
    [CAMPAIGN_ID],
  );
  for (const c of real) {
    if (c.status === "PENDING" || c.status === "FAILED") {
      await release(c.pi_id, "hold never completed");
    } else if (c.max_cents >= price) {
      const amount = price * c.qty;
      try {
        const r = await payments.capture(c.pi_id, amount);
        await db.move(c.pi_id, "CAPTURED", { captured_cents: amount, charge_id: r.chargeId, error: null });
        await db.log("capture", `${c.buyer}: captured ${$(amount)} of ${$(c.max_cents * c.qty)} hold (${c.pi_id})`);
      } catch (e) {
        await db.move(c.pi_id, "CAPTURE_FAILED", { error: msg(e) });
        await db.log("error", `Capture failed for ${c.pi_id}: ${msg(e)}`);
      }
    } else {
      await release(c.pi_id, `max ${$(c.max_cents)} below clearing price`);
    }
  }

  // Seeded buyers are DB rows only: mark them captured / cancelled virtually.
  await db.run(
    "UPDATE commitments SET status = 'CAPTURED', captured_cents = $2 * qty WHERE campaign_id = $1 AND NOT is_real AND status = 'HELD' AND max_cents >= $2",
    [CAMPAIGN_ID, price],
  );
  await db.run("UPDATE commitments SET status = 'CANCELLED' WHERE campaign_id = $1 AND NOT is_real AND status = 'HELD'", [CAMPAIGN_ID]);

  // 4. Re-check: captured demand must still meet the MOQ before paying the supplier.
  const units = (await db.one(
    "SELECT COALESCE(SUM(qty),0)::int AS u FROM commitments WHERE campaign_id = $1 AND status = 'CAPTURED'",
    [CAMPAIGN_ID],
  ))!.u as number;
  if (units < moq) {
    await db.run("UPDATE campaigns SET state = 'SHORTFALL', clearing_cents = $2, units = $3, note = $4 WHERE id = $1", [
      CAMPAIGN_ID, price, units,
      `Only ${units}/${moq} units captured. Transfers held back; captured buyers need refunds.`,
    ]);
    await db.log("shortfall", `Captured ${units} < MOQ ${moq}: transfers held back`);
    return "SHORTFALL";
  }

  // 5. One transfer per captured real charge, minus the platform margin.
  const toPay = await db.all(
    "SELECT * FROM commitments WHERE campaign_id = $1 AND is_real AND status = 'CAPTURED' AND transfer_id IS NULL ORDER BY id",
    [CAMPAIGN_ID],
  );
  for (const c of toPay) {
    const gross = c.captured_cents as number;
    const margin = Math.round((gross * MARGIN_BPS) / 10000);
    const net = gross - margin;
    try {
      const chargeId = c.charge_id || (await payments.holdStatus(c.pi_id)).chargeId;
      const tr = await payments.transfer(net, sup.account_id, chargeId, CAMPAIGN_ID);
      await db.run("UPDATE commitments SET transfer_id = $1, transfer_cents = $2, margin_cents = $3, charge_id = $4 WHERE id = $5", [
        tr, net, margin, chargeId, c.id,
      ]);
      await db.log("transfer", `${$(net)} to supplier from ${chargeId} (${tr}), platform keeps ${$(margin)}`);
    } catch (e) {
      await db.run("UPDATE commitments SET error = $1 WHERE id = $2", [`transfer: ${msg(e)}`, c.id]);
      await db.log("error", `Transfer failed for ${c.pi_id}: ${msg(e)}`);
    }
  }

  const pending = (await db.one(
    "SELECT COUNT(*)::int AS n FROM commitments WHERE campaign_id = $1 AND is_real AND status = 'CAPTURED' AND transfer_id IS NULL",
    [CAMPAIGN_ID],
  ))!.n as number;
  if (pending) {
    await db.run("UPDATE campaigns SET clearing_cents = $2, units = $3, note = $4 WHERE id = $1", [
      CAMPAIGN_ID, price, units, `${pending} transfer(s) failed. Close again to retry.`,
    ]);
    return "CLEARING";
  }
  await db.run("UPDATE campaigns SET state = 'SETTLED', clearing_cents = $2, units = $3, note = NULL WHERE id = $1", [
    CAMPAIGN_ID, price, units,
  ]);
  await db.log("settled", `Settled: ${units} units at ${$(price)}`);
  return "SETTLED";
}

async function release(piId: string, reason: string) {
  try {
    await payments.cancel(piId);
    await db.move(piId, "CANCELLED");
    await db.log("release", `Released hold ${piId} (${reason})`);
  } catch (e) {
    await db.log("error", `Cancel failed for ${piId}: ${msg(e)}`);
  }
}
