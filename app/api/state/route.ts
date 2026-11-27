import { snapshot } from "@/lib/campaign";
import { fail, json } from "@/lib/http";

export async function GET() {
  try {
    return json(await snapshot());
  } catch (e) {
    return fail(e, 500);
  }
}
