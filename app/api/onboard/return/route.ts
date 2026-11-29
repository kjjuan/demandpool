import { NextResponse } from "next/server";
import { supplier } from "@/lib/campaign";
import * as db from "@/lib/db";
import { origin } from "@/lib/http";
import * as payments from "@/lib/payments";

// Reaching return_url does NOT mean onboarding is complete: re-fetch the account.
export async function GET(req: Request) {
  const sup = await supplier();
  if (sup) {
    try {
      const { ready, detail } = await payments.supplierStatus(sup.account_id);
      await db.run("UPDATE suppliers SET ready = $1, status_detail = $2 WHERE id = $3", [ready, detail, sup.id]);
      await db.log("onboard", `Returned from onboarding: ${detail}`);
    } catch (e) {
      await db.log("error", `Status check failed: ${e instanceof Error ? e.message : e}`);
    }
  }
  return NextResponse.redirect(`${origin(req)}/platform`);
}
