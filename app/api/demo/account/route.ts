import * as db from "@/lib/db";
import { validEmail, validSession } from "@/lib/demo-data";
import { ensureHostedTables } from "@/lib/hosted";
import { body, fail, json } from "@/lib/http";
import { collectionPoints } from "@/lib/pickup";

export async function GET(request: Request) {
  const sessionId = new URL(request.url).searchParams.get("sessionId");
  if (!validSession(sessionId)) return fail("Invalid session.");
  try {
    await ensureHostedTables();
    return json({ account: await db.one("SELECT name, email, pickup_id, address_line1, address_line2, postal_code FROM demo_accounts WHERE session_id = $1", [sessionId]) });
  } catch (error) { return fail(error, 500); }
}

export async function POST(request: Request) {
  const data = await body(request);
  const name = String(data.name ?? "").trim();
  const email = String(data.email ?? "").trim().toLowerCase();
  const pickupId = String(data.pickupId ?? "east");
  const addressLine1 = String(data.addressLine1 ?? "").trim();
  const addressLine2 = String(data.addressLine2 ?? "").trim();
  const postalCode = String(data.postalCode ?? "").trim();
  const addressValid = (!addressLine1 && !addressLine2 && !postalCode) ||
    (addressLine1.length >= 2 && addressLine1.length <= 120 && addressLine2.length <= 40 && /^\d{6}$/.test(postalCode));
  if (!validSession(data.sessionId) || name.length < 2 || name.length > 80 || !validEmail(email) ||
      !collectionPoints.some(point => point.id === pickupId) || !addressValid) return fail("Enter your name, email, a Singapore pickup point and a six-digit postal code if you add an address.");
  try {
    await ensureHostedTables();
    await db.run(`INSERT INTO demo_accounts
      (session_id, name, email, pickup_id, address_line1, address_line2, postal_code, created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT (session_id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email,
        pickup_id = EXCLUDED.pickup_id, address_line1 = EXCLUDED.address_line1,
        address_line2 = EXCLUDED.address_line2, postal_code = EXCLUDED.postal_code`,
    [data.sessionId, name, email, pickupId, addressLine1, addressLine2, postalCode, Date.now() / 1000]);
    return json({ account: { name, email, pickup_id: pickupId, address_line1: addressLine1,
      address_line2: addressLine2, postal_code: postalCode } });
  } catch (error) { return fail(error, 500); }
}
