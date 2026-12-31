import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { CLEANED_BED_DATA, cleaningMinutes } from "@/lib/admissions/bed-cleaning";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { requireModulePermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── POST /api/v1/beds/:id/cleaned ───────────────────────────────────────────
// Declares a bed ready: "cleaning" → "available". Any other state is refused, so this can
// neither free an occupied bed nor lift a maintenance set by the administrator.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.tenantId) {
      return NextResponse.json({ error: "Unauthorized", success: false }, { status: 401 });
    }
    const permCheck = requireModulePermission(session, "MODULE_ADMISSION", "update");
    if (!permCheck.ok) {
      return NextResponse.json({ error: permCheck.error, success: false }, { status: permCheck.status });
    }
    const tenantId = session.user.tenantId;

    const { id } = await params;
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: "Bed not found", code: "bed_not_found", success: false }, { status: 404 });
    }
    const bed = await prisma.bed.findFirst({ where: { id, tenantId }, select: { id: true, code: true, cleaningSince: true } });
    if (!bed) {
      return NextResponse.json({ error: "Bed not found", code: "bed_not_found", success: false }, { status: 404 });
    }

    // The state is checked in the write itself: two people clicking at once, or an admission
    // racing this request, cannot both succeed.
    const now = new Date();
    const cleaned = await prisma.bed.updateMany({
      where: { id, tenantId, status: "cleaning", currentStayId: null },
      data: CLEANED_BED_DATA,
    });
    if (cleaned.count !== 1) {
      return NextResponse.json({ error: "Bed is not waiting for cleaning", code: "bed_not_cleaning", success: false }, { status: 409 });
    }

    await recordAuditEvent({
      tenantId,
      actorId: session.user.id,
      actorType: "tenant_user",
      action: "bed.cleaned",
      resourceType: "bed",
      resourceId: id,
      payload: { code: bed.code, waitedMinutes: cleaningMinutes(bed.cleaningSince, now) },
      ...extractRequestMeta(request.headers),
    });

    return NextResponse.json({ success: true, data: { id } });
  } catch (error) {
    console.error("[POST /api/v1/beds/[id]/cleaned]", error);
    return NextResponse.json({ error: "Failed to update bed", success: false }, { status: 500 });
  }
}
