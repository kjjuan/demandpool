import { timingSafeEqual } from "node:crypto";

export function platformAllowed(request: Request) {
  const key = process.env.DEMO_ADMIN_KEY;
  const provided = request.headers.get("x-demo-admin-key");
  if (!key || !provided) return false;
  const expected = Buffer.from(key);
  const actual = Buffer.from(provided);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
