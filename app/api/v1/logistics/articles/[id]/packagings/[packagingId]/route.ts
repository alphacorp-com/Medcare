import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { recordAuditEvent, extractRequestMeta } from "@/lib/audit";
import { logisticsGuard } from "@/lib/logistics/guard";

// ── PATCH /api/v1/logistics/articles/:id/packagings/:packagingId ────────────
// Body: { isActive }. The only change allowed on a packaging.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; packagingId: string }> }) {
  try {
    const guard = await logisticsGuard("update");
    if (!guard.ok) return guard.response;
    const { id, packagingId } = await params;

    const body = (await request.json().catch(() => null)) as { isActive?: unknown } | null;
    if (typeof body?.isActive !== "boolean") return NextResponse.json({ error: "Invalid body", success: false }, { status: 400 });

    const result = await prisma.articlePackaging.updateMany({
      where: { id: packagingId, itemId: id, tenantId: guard.tenantId },
      data: { isActive: body.isActive },
    });
    if (result.count !== 1) return NextResponse.json({ error: "Packaging not found", success: false }, { status: 404 });

    await recordAuditEvent({
      tenantId: guard.tenantId,
      actorId: guard.userId,
      actorType: "tenant_user",
      action: "logistics.packaging_update",
      resourceType: "article_packaging",
      resourceId: packagingId,
      payload: { isActive: body.isActive },
      ...extractRequestMeta(request.headers),
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PATCH /api/v1/logistics/articles/[id]/packagings/[packagingId]]", error);
    return NextResponse.json({ error: "Failed to update packaging", success: false }, { status: 500 });
  }
}
