import * as db from "@/lib/db";
import { ensureDemoTables } from "@/lib/demo-data";
import { campaigns, getCampaign } from "@/lib/campaign-catalog";
import type { CatalogCampaign } from "@/lib/campaign-catalog";
import { clear, type Tier } from "@/lib/clearing";

export type Phase = "GATHERING_INTEREST" | "SOURCING" | "ACTIVE" | "CLEARING" | "EXECUTING" |
  "PAYMENT_RECOVERY" | "PROCUREMENT" | "FULFILLING" | "COMPLETED" | "CANCELLED";

export type Quote = {
  supplier: string;
  expires: number;
  capacity: number;
  retailCents: number;
  recordedAt: number;
  tiers: Tier[];
  seedDemo: boolean;
};

export type Hosted = {
  id: number;
  session_id: string;
  name: string;
  email: string;
  creator_kind: "PLATFORM" | "MEMBER";
  demo_seeded: boolean;
  title: string;
  source_url: string;
  variant: string;
  note: string;
  status: "SUBMITTED" | "PUBLISHED" | "DECLINED";
  phase: Phase | null;
  price_cents: number | null;
  target_buyers: number | null;
  subscribers: number;
  buyers?: number;
  deadline: number | null;
  quote: Quote | null;
  offer_from_cents?: number | null;
  final_cents: number | null;
  final_moq: number | null;
  final_units: number | null;
  decision_at: number | null;
  frozen_at: number | null;
  rejection_reason: string | null;
  partner_account: string | null;
  created_at: number;
  published_at: number | null;
  error: string | null;
  cancel_requested: boolean;
};

export const now = () => Math.floor(Date.now() / 1000);
export const paymentCampaignId = (id: number) => -id; // Positive IDs are reserved for the original demo.
export const acceptingHolds = (item: Hosted) => item.phase === "ACTIVE" && (item.deadline ?? 0) > now();


let ready: Promise<void> | null = null;
export function ensureHostedTables() {
  if (!ready) ready = db.run(`
    CREATE TABLE IF NOT EXISTS demo_accounts (
      session_id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, created_at DOUBLE PRECISION NOT NULL
    );
    ALTER TABLE demo_accounts ADD COLUMN IF NOT EXISTS pickup_id TEXT NOT NULL DEFAULT 'east';
    ALTER TABLE demo_accounts
      ADD COLUMN IF NOT EXISTS address_line1 TEXT NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS address_line2 TEXT NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS postal_code TEXT NOT NULL DEFAULT '';
    CREATE TABLE IF NOT EXISTS hosted_campaigns (
      id SERIAL PRIMARY KEY, session_id TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL,
      title TEXT NOT NULL, source_url TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'SUBMITTED', price_cents INTEGER, target_buyers INTEGER,
      created_at DOUBLE PRECISION NOT NULL, published_at DOUBLE PRECISION
    );
    ALTER TABLE hosted_campaigns
      ADD COLUMN IF NOT EXISTS phase TEXT,
      ADD COLUMN IF NOT EXISTS variant TEXT NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS product_key TEXT,
      ADD COLUMN IF NOT EXISTS deadline BIGINT,
      ADD COLUMN IF NOT EXISTS quote JSONB,
      ADD COLUMN IF NOT EXISTS final_cents INTEGER,
      ADD COLUMN IF NOT EXISTS final_moq INTEGER,
      ADD COLUMN IF NOT EXISTS final_units INTEGER,
      ADD COLUMN IF NOT EXISTS decision_at BIGINT,
      ADD COLUMN IF NOT EXISTS frozen_at BIGINT,
      ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
      ADD COLUMN IF NOT EXISTS partner_account TEXT,
      ADD COLUMN IF NOT EXISTS error TEXT,
      ADD COLUMN IF NOT EXISTS execution_token TEXT,
      ADD COLUMN IF NOT EXISTS execution_until BIGINT,
      ADD COLUMN IF NOT EXISTS last_attempt_at BIGINT;
    ALTER TABLE hosted_campaigns
      ADD COLUMN IF NOT EXISTS cancel_requested BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS creator_kind TEXT NOT NULL DEFAULT 'MEMBER',
      ADD COLUMN IF NOT EXISTS demo_seeded BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE commitments
      ADD COLUMN IF NOT EXISTS session_id TEXT,
      ADD COLUMN IF NOT EXISTS pickup_id TEXT,
      ADD COLUMN IF NOT EXISTS refund_id TEXT,
      ADD COLUMN IF NOT EXISTS payment_key TEXT;
    CREATE UNIQUE INDEX IF NOT EXISTS hosted_payment_key
      ON commitments(payment_key) WHERE payment_key IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS hosted_product_key
      ON hosted_campaigns(product_key) WHERE status <> 'DECLINED';
    CREATE UNIQUE INDEX IF NOT EXISTS hosted_buyer_commitment
      ON commitments(campaign_id, session_id) WHERE campaign_id < 0 AND session_id IS NOT NULL AND status IN ('PENDING','HELD','CAPTURED');
    CREATE TABLE IF NOT EXISTS hosted_subscriptions (
      campaign_id INTEGER REFERENCES hosted_campaigns(id), session_id TEXT NOT NULL,
      created_at BIGINT NOT NULL, PRIMARY KEY (campaign_id, session_id)
    );
    CREATE TABLE IF NOT EXISTS hosted_notifications (
      id SERIAL PRIMARY KEY, campaign_id INTEGER REFERENCES hosted_campaigns(id),
      session_id TEXT NOT NULL, kind TEXT NOT NULL, message TEXT NOT NULL,
      created_at BIGINT NOT NULL, read_at BIGINT,
      UNIQUE (campaign_id, session_id, kind)
    );
    CREATE INDEX IF NOT EXISTS idx_hosted_notifications_session
      ON hosted_notifications(session_id, created_at DESC);
    UPDATE hosted_campaigns SET phase = 'GATHERING_INTEREST'
      WHERE status = 'PUBLISHED' AND phase IS NULL;
    UPDATE hosted_campaigns SET demo_seeded = TRUE, name = 'Demo member'
      WHERE session_id = 'sample-discovery';
    DELETE FROM hosted_subscriptions WHERE session_id LIKE 'marketplace-%' OR session_id = 'sample-discovery';
    INSERT INTO hosted_subscriptions (campaign_id, session_id, created_at)
      SELECT id, session_id, created_at FROM hosted_campaigns WHERE status = 'PUBLISHED' AND NOT demo_seeded
      ON CONFLICT DO NOTHING;
    CREATE INDEX IF NOT EXISTS idx_hosted_status ON hosted_campaigns(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_hosted_owner ON hosted_campaigns(session_id, created_at);
  `).catch((error) => { ready = null; throw error; });
  return ready;
}

export function safeProductUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 1800) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || !url.hostname.includes(".") || url.username || url.password) return null;
    if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(url.hostname)) return null;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url.toString();
  } catch { return null; }
}

export function productKey(source: string | null, title: string, variant: string) {
  const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
  return JSON.stringify([source?.replace(/\/$/, "") ?? normalize(title), normalize(variant)]);
}

export function knownProduct(source: string) {
  return campaigns.find((item) => safeProductUrl(item.retailUrl) === source || safeProductUrl(item.wholesaleUrl) === source);
}

export async function getHosted(id: number): Promise<Hosted | null> {
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) return null;
  await ensureHostedTables();
  await ensureDemoTables();
  return await db.one(`
    SELECT h.*, (SELECT count(*)::integer FROM demo_orders o WHERE o.slug = 'hosted-' || h.id AND o.status = 'PAID') AS buyers,
      (SELECT count(*)::integer FROM hosted_subscriptions s WHERE s.campaign_id = h.id) AS subscribers
    FROM hosted_campaigns h WHERE h.id = $1`, [id]) as Hosted | null;
}

export async function publishedHosted(): Promise<Hosted[]> {
  await ensureHostedTables();
  await ensureDemoTables();
  await seedMarketplace();
  const items = await db.all(`
    SELECT h.id, h.title, h.variant, h.source_url, h.status, h.phase, h.price_cents, h.target_buyers, h.final_cents, h.quote,
      h.name, h.creator_kind, h.demo_seeded, h.deadline, h.published_at,
      (SELECT count(*)::integer FROM demo_orders o WHERE o.slug = 'hosted-' || h.id AND o.status = 'PAID') AS buyers,
      (SELECT count(*)::integer FROM hosted_subscriptions s WHERE s.campaign_id = h.id) AS subscribers
    FROM hosted_campaigns h WHERE h.status = 'PUBLISHED' ORDER BY h.published_at DESC`) as Hosted[];
  return await Promise.all(items.map(async item => {
    const price = item.phase === "ACTIVE" ? (await quoteProgress(item)).priceCents : null;
    const offer = item.phase === "ACTIVE" && item.quote?.tiers.length ? Math.max(...item.quote.tiers.map(tier => tier.priceCents)) : null;
    return { ...item, quote: null, price_cents: price, offer_from_cents: offer };
  }));
}

async function seedMarketplace() {
  const timestamp = now();
  const examples = [
    { slug: "xiaomi-smart-humidifier", name: "The Collective", kind: "PLATFORM", phase: "ACTIVE",
      note: "A home comfort group with a supplier offer ready. Choose the exact variant before committing." },
    { slug: "ironing-board-cover", name: "Amelia", kind: "MEMBER", phase: "SOURCING",
      note: "Looking for a good fit and durable fabric before the group opens for purchase." },
    { slug: "washing-machine-tablets", name: "Daniel", kind: "MEMBER", phase: "GATHERING_INTEREST",
      note: "An everyday essential that could be cheaper when we buy together." },
  ] as const;
  for (const example of examples) {
    const product = getCampaign(example.slug)!;
    const source = safeProductUrl(product.retailUrl)!;
    const quote: Quote | null = example.phase === "ACTIVE" ? {
      supplier: "Demo supplier", expires: timestamp + 86400 * 21, capacity: 120,
      retailCents: product.retailCents, recordedAt: timestamp, seedDemo: false,
      tiers: [{ moq: 1, priceCents: product.lowTierCents }, { moq: 25, priceCents: product.highTierCents }],
    } : null;
    await db.run(`INSERT INTO hosted_campaigns
      (session_id, name, email, title, source_url, note, product_key, status, phase, quote, deadline,
       creator_kind, demo_seeded, created_at, published_at)
      VALUES ($1,$2,'demo@example.com',$3,$4,$5,$6,'PUBLISHED',$7,$8,$9,$10,TRUE,$11,$11)
      ON CONFLICT DO NOTHING`, [
      `marketplace-${example.slug}`, example.name, product.name, source, example.note,
      productKey(source, product.name, ""), example.phase, quote ? JSON.stringify(quote) : null,
      quote ? timestamp + 86400 * 14 : null, example.kind, timestamp,
    ]);
  }
}

export async function quoteProgress(item: Hosted) {
  const rows = await db.all(`
    SELECT max_cents, SUM(qty)::integer AS qty FROM commitments
    WHERE campaign_id = $1 AND status = 'HELD' AND (NOT is_real OR capture_before > $2)
    GROUP BY max_cents`, [paymentCampaignId(item.id), now()]);
  return clear(item.quote?.tiers ?? [], rows.map(row => ({ maxCents: Number(row.max_cents), qty: Number(row.qty), authorizationValid: true })), item.quote?.capacity);
}

export async function getAnyCampaign(slug: string): Promise<CatalogCampaign | undefined> {
  const catalog = getCampaign(slug);
  if (catalog) return catalog;
  const match = /^hosted-(\d+)$/.exec(slug);
  if (!match) return undefined;
  const hosted = await getHosted(Number(match[1]));
  return hosted?.status === "PUBLISHED" ? asCatalog(hosted) : undefined;
}

export function asCatalog(item: Hosted): CatalogCampaign {
  const tiers = item.quote?.tiers ?? [];
  const price = item.price_cents ?? 0;
  const product = knownProduct(item.source_url);
  return {
    slug: `hosted-${item.id}`, name: item.title, category: "Community hosted", isHosted: true,
    imageSrc: product?.imageSrc, imageAlt: product?.imageAlt,
    retailCents: item.quote?.retailCents ?? 0, sold30Days: null, salesLabel: `${item.buyers ?? 0} joined`,
    retailSourceLabel: "Submitted product link", retailListingTitle: item.title,
    retailUrl: item.source_url, wholesaleUrl: item.source_url,
    tiers: tiers.map(tier => ({ quantity: `${tier.moq} units`, usd: "", sgdCents: tier.priceCents })),
    lowTierCents: tiers.length ? Math.min(...tiers.map(tier => tier.priceCents)) : price,
    highTierCents: tiers.length ? Math.max(...tiers.map(tier => tier.priceCents)) : price,
    lowTierMultiple: "—", highTierMultiple: "—", matchLabel: "Platform reviewed", matchNote: item.note,
  };
}
