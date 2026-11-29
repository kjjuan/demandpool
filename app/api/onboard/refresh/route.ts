import { NextResponse } from "next/server";
import { origin } from "@/lib/http";

export function GET(request: Request) {
  return NextResponse.redirect(`${origin(request)}/platform`);
}
