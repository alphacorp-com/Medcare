import { NextResponse } from "next/server";
import { getSettings, saveSettings } from "@/lib/logistics/accounting";
import { parseSettings } from "@/lib/logistics/accounting-input";
import { logisticsGuard } from "@/lib/logistics/guard";
import { badInput, jsonBody } from "@/lib/logistics/purchasing-http";

// Accounting settings need the `validate` right: they decide what the accountant receives.

// ── GET /api/v1/logistics/accounting/settings ── { configured, settings } (the suggestion until saved)
export async function GET() {
  try {
    const guard = await logisticsGuard("validate");
    if (!guard.ok) return guard.response;
    return NextResponse.json({ data: await getSettings(guard.tenantId), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/accounting/settings]", error);
    return NextResponse.json({ error: "Failed to fetch settings", success: false }, { status: 500 });
  }
}

// ── PUT /api/v1/logistics/accounting/settings ── saves the accounts, journals and file conventions
export async function PUT(request: Request) {
  try {
    const guard = await logisticsGuard("validate");
    if (!guard.ok) return guard.response;
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseSettings(body);
    if (!parsed.ok) return badInput(parsed.error);
    await saveSettings(guard, parsed.value);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PUT /api/v1/logistics/accounting/settings]", error);
    return NextResponse.json({ error: "Failed to save settings", success: false }, { status: 500 });
  }
}
