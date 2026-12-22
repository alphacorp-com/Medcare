import { NextResponse } from "next/server";
import { createApiKey, listApiKeys } from "@/lib/logistics/api-keys";
import { parseApiKey } from "@/lib/logistics/api-keys-input";
import { logisticsGuard } from "@/lib/logistics/guard";
import { badInput, jsonBody } from "@/lib/logistics/purchasing-http";
import { servicesFailure } from "@/lib/logistics/services-http";

// Access keys give a program read access to the facility's data: managing them needs `validate`.

// ── GET /api/v1/logistics/api-keys ── the keys (never their secret)
export async function GET() {
  try {
    const guard = await logisticsGuard("validate");
    if (!guard.ok) return guard.response;
    return NextResponse.json({ data: await listApiKeys(guard.tenantId), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/api-keys]", error);
    return NextResponse.json({ error: "Failed to fetch keys", success: false }, { status: 500 });
  }
}

// ── POST /api/v1/logistics/api-keys ── { name, expiresAt? }; the answer carries the key, once
export async function POST(request: Request) {
  try {
    const guard = await logisticsGuard("validate");
    if (!guard.ok) return guard.response;
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseApiKey(body);
    if (!parsed.ok) return badInput(parsed.error);
    return NextResponse.json({ data: await createApiKey(guard, parsed.value), success: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const refusal = servicesFailure(error);
    if (refusal) return refusal;
    console.error("[POST /api/v1/logistics/api-keys]", error);
    return NextResponse.json({ error: "Failed to create key", success: false }, { status: 500 });
  }
}
