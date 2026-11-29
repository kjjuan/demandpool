/**
 * Postgres access.
 * - DATABASE_URL / POSTGRES_URL set (Neon on Vercel) -> node-postgres pool.
 * - Otherwise -> PGlite, an embedded Postgres. Saved to ./.pglite locally,
 *   in memory on Vercel (so set up Neon for the deployed app).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
export type Row = Record<string, any>;
type Query = (text: string, params?: unknown[]) => Promise<Row[]>;
type Driver = { query: Query; transaction: <T>(work: (query: Query) => Promise<T>) => Promise<T>; kind: "postgres" | "pglite" };
export type Transaction = { all: Query; one: (sql: string, params?: unknown[]) => Promise<Row | null>; run: (sql: string, params?: unknown[]) => Promise<void> };

const SCHEMA = `
CREATE TABLE IF NOT EXISTS suppliers (
  id SERIAL PRIMARY KEY,
  account_id TEXT,
  api_version TEXT,
  ready BOOLEAN DEFAULT FALSE,
  status_detail TEXT,
  created_at DOUBLE PRECISION
);
CREATE TABLE IF NOT EXISTS campaigns (
  id INTEGER PRIMARY KEY,
  product TEXT,
  state TEXT,
  deadline DOUBLE PRECISION,
  clearing_cents INTEGER,
  units INTEGER,
  note TEXT,
  created_at DOUBLE PRECISION
);
CREATE TABLE IF NOT EXISTS tiers (
  id SERIAL PRIMARY KEY,
  campaign_id INTEGER,
  price_cents INTEGER,
  moq INTEGER
);
CREATE TABLE IF NOT EXISTS commitments (
  id SERIAL PRIMARY KEY,
  campaign_id INTEGER,
  buyer TEXT,
  max_cents INTEGER,
  qty INTEGER,
  is_real BOOLEAN DEFAULT FALSE,
  status TEXT,
  pi_id TEXT UNIQUE,
  charge_id TEXT,
  capture_before BIGINT,
  captured_cents INTEGER,
  margin_cents INTEGER,
  transfer_cents INTEGER,
  transfer_id TEXT,
  error TEXT,
  created_at DOUBLE PRECISION
);
CREATE INDEX IF NOT EXISTS idx_commit_campaign ON commitments(campaign_id, status);
CREATE TABLE IF NOT EXISTS events (
  id SERIAL PRIMARY KEY,
  ts DOUBLE PRECISION,
  kind TEXT,
  detail TEXT
);
CREATE TABLE IF NOT EXISTS processed_events (event_id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
`;

const g = globalThis as unknown as { __dpDriver?: Promise<Driver> };

async function makeDriver(): Promise<Driver> {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  let driver: Driver;
  if (url) {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: url, max: 3 });
    driver = { kind: "postgres", query: async (t, p) => (await pool.query(t, p as any[])).rows,
      transaction: async (work) => {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const result = await work(async (t, p) => (await client.query(t, p as any[])).rows);
          await client.query("COMMIT");
          return result;
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        } finally { client.release(); }
      },
    };
  } else {
    const { PGlite } = await import("@electric-sql/pglite");
    const pg = process.env.VERCEL ? new PGlite() : new PGlite(process.env.PGLITE_DIR || "./.pglite");
    await pg.waitReady;
    driver = {
      kind: "pglite",
      query: async (t, p) => {
        if (!p || p.length === 0) {
          const res = await pg.exec(t);
          return (res[res.length - 1]?.rows ?? []) as Row[];
        }
        return (await pg.query(t, p as any[])).rows as Row[];
      },
      transaction: (work) => pg.transaction(async tx => work(async (t, p) => {
        if (!p || p.length === 0) {
          const res = await tx.exec(t);
          return (res[res.length - 1]?.rows ?? []) as Row[];
        }
        return (await tx.query(t, p as any[])).rows as Row[];
      })),
    };
  }
  // Concurrent serverless cold starts can race on CREATE TABLE; retry once.
  try {
    await driver.query(SCHEMA);
  } catch {
    await new Promise((r) => setTimeout(r, 300));
    await driver.query(SCHEMA);
  }
  return driver;
}

function driver(): Promise<Driver> {
  if (!g.__dpDriver) {
    g.__dpDriver = makeDriver().catch((e) => {
      g.__dpDriver = undefined;
      throw e;
    });
  }
  return g.__dpDriver;
}

export async function dbKind() {
  return (await driver()).kind;
}

export async function all(sql: string, params: unknown[] = []): Promise<Row[]> {
  return (await driver()).query(sql, params);
}

export async function one(sql: string, params: unknown[] = []): Promise<Row | null> {
  return (await all(sql, params))[0] ?? null;
}

export async function run(sql: string, params: unknown[] = []): Promise<void> {
  await all(sql, params);
}

export async function transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
  return (await driver()).transaction(query => work({
    all: query,
    one: async (sql, params = []) => (await query(sql, params))[0] ?? null,
    run: async (sql, params = []) => { await query(sql, params); },
  }));
}

export async function log(kind: string, detail: string) {
  await run("INSERT INTO events (ts, kind, detail) VALUES ($1, $2, $3)", [Date.now() / 1000, kind, detail]);
}

export async function getSetting(key: string): Promise<string | null> {
  return (await one("SELECT value FROM settings WHERE key = $1", [key]))?.value ?? null;
}

export async function setSetting(key: string, value: string) {
  await run(
    "INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    [key, value],
  );
}

/**
 * Allowed status moves. Webhooks can arrive late or out of order, so a stale
 * event must never move a commitment backwards (e.g. CAPTURED -> HELD).
 */
const TRANSITIONS: Record<string, string[]> = {
  PENDING: ["HELD", "FAILED", "CAPTURED", "CANCELLED"],
  FAILED: ["HELD", "CANCELLED"],
  HELD: ["CAPTURED", "CAPTURE_FAILED", "CANCELLED"],
  CAPTURE_FAILED: ["CAPTURED", "CANCELLED"],
  CAPTURED: [],
  CANCELLED: [],
};

export async function move(piId: string, status: string, fields: Record<string, unknown> = {}): Promise<boolean> {
  const row = await one("SELECT id, status FROM commitments WHERE pi_id = $1", [piId]);
  if (!row) return false;
  if (status !== row.status && !(TRANSITIONS[row.status] ?? []).includes(status)) return false;
  const keys = Object.keys(fields);
  const sets = ["status = $1", ...keys.map((k, i) => `${k} = $${i + 2}`)];
  return Boolean(await one(`UPDATE commitments SET ${sets.join(", ")} WHERE id = $${keys.length + 2} AND status = $${keys.length + 3} RETURNING id`, [
    status,
    ...keys.map((k) => fields[k]),
    row.id,
    row.status,
  ]));
}
