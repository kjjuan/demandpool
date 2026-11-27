import { NextResponse } from "next/server";
import { supplier } from "@/lib/campaign";
import { origin } from "@/lib/http";
import * as payments from "@/lib/payments";

// Account Links are single-use and expire within minutes: mint a fresh one.
export async function GET(req: Request) {
  const base = origin(req);
  const sup = await supplier();
  if (!sup) return NextResponse.redirect(`${base}/`);
  const url = await payments.onboardingLink(sup.account_id, `${base}/api/onboard/return`, `${base}/api/onboard/refresh`);
  return NextResponse.redirect(url);
}
