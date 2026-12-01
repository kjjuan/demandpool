import { close } from "@/lib/campaign";
import { fail, json } from "@/lib/http";
import { platformAllowed } from "@/lib/platform-access";

export const maxDuration = 60;

export async function POST(req: Request) {
  if (!platformAllowed(req)) return fail("Platform access required.", 401);
  try {
    return json({ state: await close() });
  } catch (e) {
    return fail(e);
  }
}
