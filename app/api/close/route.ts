import { close } from "@/lib/campaign";
import { fail, json } from "@/lib/http";

export const maxDuration = 60;

export async function POST() {
  try {
    return json({ state: await close() });
  } catch (e) {
    return fail(e);
  }
}
