import * as db from "@/lib/db";
import { ensureHostedTables, now } from "@/lib/hosted";
import { executeHosted } from "@/lib/hosted-purchases";
import { fail, json } from "@/lib/http";
import { platformAllowed } from "@/lib/platform-access";

export const maxDuration = 60;

export async function POST(request: Request) {
  if (!platformAllowed(request)) return fail("Platform access required.", 401);
  await ensureHostedTables();
  const next = await db.one(`SELECT id FROM hosted_campaigns
    WHERE (phase = 'ACTIVE' AND deadline <= $1 OR phase IN ('CLEARING','EXECUTING','PAYMENT_RECOVERY','PROCUREMENT'))
      AND (execution_until IS NULL OR execution_until < $1)
    ORDER BY last_attempt_at NULLS FIRST, deadline, id LIMIT 1`, [now()]);
  if (!next) return json({ campaign: null });
  try {
    return json({ campaign: next.id, phase: await executeHosted(next.id) });
  } catch (error) { return fail(error, 409); }
}
