import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { leaveError } from "@/lib/hr/leave-access";
import { UUID_RE } from "@/lib/hr/leave-http";
import { canManageFile, parseContract } from "@/lib/hr/staff-file";
import { auditStaffFile, openStaffFile } from "@/lib/hr/staff-file-service";

type Params = { params: Promise<{ id: string; itemId: string }> };

// ── PATCH /api/v1/hr/staff-files/:id/contracts/:itemId ──────────────────────
// Correct a contract. MODULE_HR update.
export async function PATCH(request: Request, { params }: Params) {
  try {
    const { id, itemId } = await params;
    const opened = await openStaffFile(id);
    if (!opened.ok) return opened.response;
    const { access, viewer, staffMemberId } = opened;
    if (!canManageFile(viewer)) return leaveError("forbidden", 403);
    if (!UUID_RE.test(itemId)) return leaveError("not_found", 404);
    const parsed = parseContract(await request.json().catch(() => null));
    if (!parsed.ok) return leaveError(parsed.error, 400);

    // The contract must belong to this very file, in this facility.
    const updated = await prisma.staffContract.updateMany({ where: { id: itemId, tenantId: access.tenantId, staffMemberId }, data: parsed.value });
    if (updated.count === 0) return leaveError("not_found", 404);
    await auditStaffFile(request, access, "staff_contract_saved", staffMemberId, itemId, { kind: parsed.value.kind, created: false });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PATCH /api/v1/hr/staff-files/:id/contracts/:itemId]", error);
    return leaveError("server_error", 500);
  }
}

// ── DELETE /api/v1/hr/staff-files/:id/contracts/:itemId ─────────────────────
// Remove a contract entered by mistake. MODULE_HR update; the audit trail keeps what it was.
export async function DELETE(request: Request, { params }: Params) {
  try {
    const { id, itemId } = await params;
    const opened = await openStaffFile(id);
    if (!opened.ok) return opened.response;
    const { access, viewer, staffMemberId } = opened;
    if (!canManageFile(viewer)) return leaveError("forbidden", 403);
    if (!UUID_RE.test(itemId)) return leaveError("not_found", 404);

    const contract = await prisma.staffContract.findFirst({ where: { id: itemId, tenantId: access.tenantId, staffMemberId }, select: { kind: true, startDate: true, endDate: true } });
    if (!contract) return leaveError("not_found", 404);
    await prisma.staffContract.deleteMany({ where: { id: itemId, tenantId: access.tenantId, staffMemberId } });
    await auditStaffFile(request, access, "staff_contract_deleted", staffMemberId, itemId, {
      kind: contract.kind, startDate: contract.startDate.toISOString().slice(0, 10), endDate: contract.endDate?.toISOString().slice(0, 10) ?? null,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[DELETE /api/v1/hr/staff-files/:id/contracts/:itemId]", error);
    return leaveError("server_error", 500);
  }
}
