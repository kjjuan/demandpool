import { seed } from "@/lib/campaign";
import { body, fail, json } from "@/lib/http";

export async function POST(req: Request) {
  const data = await body(req);
  try {
    return json({ added: await seed(Number(data.n ?? 10), Number(data.cap_cents ?? 1500)) });
  } catch (e) {
    return fail(e);
  }
}
