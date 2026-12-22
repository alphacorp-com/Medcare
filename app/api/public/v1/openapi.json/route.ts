import { NextResponse } from "next/server";
import { OPENAPI } from "@/lib/logistics/openapi";

// ── GET /api/public/v1/openapi.json ── description of the public API; no key needed to read it
export function GET() {
  return NextResponse.json(OPENAPI);
}
