import { getCampaign } from "@/lib/campaign-catalog";
import { ensureDemoTables, validEmail, validSession } from "@/lib/demo-data";
import * as db from "@/lib/db";
import { body, fail, json } from "@/lib/http";

export async function POST(request: Request) {
  const data = await body(request);
  if (!validSession(data.sessionId) || !validEmail(data.email) || !getCampaign(String(data.slug))) return fail("Enter a valid email and campaign.");
  try {
    await ensureDemoTables();
    await db.run("INSERT INTO demo_subscriptions (session_id, slug, email, created_at) VALUES ($1, $2, $3, $4) ON CONFLICT (session_id, slug, email) DO NOTHING", [data.sessionId, data.slug, data.email, Date.now() / 1000]);
    return json({ subscribed: true });
  } catch (error) { return fail(error, 500); }
}

export async function GET(request: Request) {
  const sessionId = new URL(request.url).searchParams.get("sessionId");
  if (!validSession(sessionId)) return fail("Invalid session.");
  try {
    await ensureDemoTables();
    return json({ subscriptions: await db.all("SELECT slug, email, created_at FROM demo_subscriptions WHERE session_id = $1 ORDER BY created_at DESC", [sessionId]) });
  } catch (error) { return fail(error, 500); }
}
