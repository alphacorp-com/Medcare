import { NextResponse } from "next/server";
import { logisticsGuard } from "@/lib/logistics/guard";
import { badInput, jsonBody } from "@/lib/logistics/purchasing-http";
import { saveRecipe } from "@/lib/logistics/recipes";
import { parseRecipe } from "@/lib/logistics/recipes-input";
import { servicesFailure } from "@/lib/logistics/services-http";
import { uuid } from "@/lib/stock/input";

// ── PUT /api/v1/logistics/recipes/:id ── { lines: [{ itemId, locationId, quantity }] } replaces the
// recipe of the laboratory exam :id (a catalogue entry); an empty list removes it.
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await logisticsGuard("update");
    if (!guard.ok) return guard.response;
    const id = uuid((await params).id);
    if (!id) return NextResponse.json({ error: "catalog_entry_not_found", success: false }, { status: 404 });
    const body = await jsonBody(request);
    if (!body) return badInput("invalid_body");
    const parsed = parseRecipe(body);
    if (!parsed.ok) return badInput(parsed.error, parsed.line);
    await saveRecipe(guard, id, parsed.value);
    return NextResponse.json({ success: true });
  } catch (error) {
    const refusal = servicesFailure(error);
    if (refusal) return refusal;
    console.error("[PUT /api/v1/logistics/recipes/[id]]", error);
    return NextResponse.json({ error: "Failed to save recipe", success: false }, { status: 500 });
  }
}
