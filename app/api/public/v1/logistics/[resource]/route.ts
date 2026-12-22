import { NextResponse } from "next/server";
import { authenticateApiKey } from "@/lib/logistics/api-keys";
import { LOADERS, parsePage, RESOURCES, type Resource } from "@/lib/logistics/public-api";

// ── GET /api/public/v1/logistics/:resource?limit=&after= ── read-only, authenticated by access key
// (Authorization: Bearer mck_…). Resources: articles, suppliers, orders, invoices, stock.
// Answer: { data: [...], nextCursor: <id or null> }; pass nextCursor as `after` for the next page.
export async function GET(request: Request, { params }: { params: Promise<{ resource: string }> }) {
  try {
    const auth = await authenticateApiKey(request, "logistics:read");
    if (!auth.ok) return auth.response;
    const name = (await params).resource;
    if (!RESOURCES.some((r) => r === name)) return NextResponse.json({ error: "unknown_resource", success: false }, { status: 404 });
    const page = parsePage(new URL(request.url).searchParams);
    if (!page) return NextResponse.json({ error: "invalid_paging", success: false }, { status: 400 });
    const result = await LOADERS[name as Resource](auth.tenantId, page);
    return NextResponse.json({ ...result, success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[GET /api/public/v1/logistics/[resource]]", error);
    return NextResponse.json({ error: "Request failed", success: false }, { status: 500 });
  }
}
