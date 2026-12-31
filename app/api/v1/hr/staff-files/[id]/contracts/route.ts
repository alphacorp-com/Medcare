import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { leaveError } from "@/lib/hr/leave-access";
import { canManageFile, parseContract } from "@/lib/hr/staff-file";
import { auditStaffFile, openStaffFile } from "@/lib/hr/staff-file-service";

// ── POST /api/v1/hr/staff-files/:id/contracts ──────────────────────────────
// Add a contract to a file. MODULE_HR update.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const opened = await openStaffFile((await params).id);
    if (!opened.ok) return opened.response;
    const { access, viewer, staffMemberId } = opened;
    if (!canManageFile(viewer)) return leaveError("forbidden", 403);
    const parsed = parseContract(await request.json().catch(() => null));
    if (!parsed.ok) return leaveError(parsed.error, 400);

    const created = await prisma.staffContract.create({ data: { ...parsed.value, tenantId: access.tenantId, staffMemberId, createdById: access.userId }, select: { id: true, kind: true } });
    await auditStaffFile(request, access, "staff_contract_saved", staffMemberId, created.id, { kind: created.kind, created: true });
    return NextResponse.json({ success: true, data: { id: created.id } }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/v1/hr/staff-files/:id/contracts]", error);
    return leaveError("server_error", 500);
  }
}
