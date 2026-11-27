import * as db from "@/lib/db";

let ready: Promise<void> | null = null;

export function ensureDemoTables() {
  if (!ready) ready = db.run(`
    CREATE TABLE IF NOT EXISTS demo_orders (
      id SERIAL PRIMARY KEY,
      session_id TEXT NOT NULL,
      slug TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      address_line1 TEXT NOT NULL,
      address_line2 TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL,
      postal_code TEXT NOT NULL,
      payment_intent_id TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING',
      created_at DOUBLE PRECISION NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_demo_orders_session ON demo_orders(session_id, created_at);
    CREATE TABLE IF NOT EXISTS demo_subscriptions (
      id SERIAL PRIMARY KEY,
      session_id TEXT NOT NULL,
      slug TEXT NOT NULL,
      email TEXT NOT NULL,
      created_at DOUBLE PRECISION NOT NULL,
      UNIQUE(session_id, slug, email)
    );
    CREATE INDEX IF NOT EXISTS idx_demo_subscriptions_session ON demo_subscriptions(session_id);
  `).catch((error) => { ready = null; throw error; });
  return ready;
}

export const validSession = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export const validEmail = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
