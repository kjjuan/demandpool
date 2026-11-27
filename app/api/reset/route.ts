import { SCENARIOS, reset } from "@/lib/campaign";
import { body, fail, json } from "@/lib/http";

export const maxDuration = 60;

export async function POST(req: Request) {
  const scenario = String((await body(req)).scenario ?? "demo");
  if (!(scenario in SCENARIOS)) return fail("Unknown scenario");
  try {
    await reset(scenario);
    return json({ ok: true });
  } catch (e) {
    return fail(e, 500);
  }
}
