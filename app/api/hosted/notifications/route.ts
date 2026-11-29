import * as db from "@/lib/db";
import { validSession } from "@/lib/demo-data";
import { ensureHostedTables, now } from "@/lib/hosted";
import { body, fail, json } from "@/lib/http";

export async function GET(request: Request) {
  const sessionId = new URL(request.url).searchParams.get("sessionId");
  if (!validSession(sessionId)) return fail("Invalid session.");
  try {
    await ensureHostedTables();
    const [updates, count] = await Promise.all([
      db.all(`SELECT n.id, n.kind, n.message, n.created_at, n.read_at,
          h.id AS campaign_id, h.title
        FROM hosted_notifications n JOIN hosted_campaigns h ON h.id = n.campaign_id
        WHERE n.session_id = $1 ORDER BY n.created_at DESC, n.id DESC LIMIT 20`, [sessionId]),
      db.one("SELECT COUNT(*)::int AS unread FROM hosted_notifications WHERE session_id = $1 AND read_at IS NULL", [sessionId]),
    ]);
    return json({ updates, unread: count?.unread ?? 0 });
  } catch (error) { return fail(error, 500); }
}

export async function POST(request: Request) {
  const data = await body(request);
  if (!validSession(data.sessionId)) return fail("Invalid session.");
  try {
    await ensureHostedTables();
    await db.run("UPDATE hosted_notifications SET read_at = $2 WHERE session_id = $1 AND read_at IS NULL", [data.sessionId, now()]);
    return json({ ok: true });
  } catch (error) { return fail(error, 500); }
}
