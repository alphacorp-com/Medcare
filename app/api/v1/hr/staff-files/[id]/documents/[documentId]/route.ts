import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { leaveError } from "@/lib/hr/leave-access";
import { UUID_RE } from "@/lib/hr/leave-http";
import { canManageFile } from "@/lib/hr/staff-file";
import { auditStaffFile, openStaffFile } from "@/lib/hr/staff-file-service";
import { parseDocumentRemoval } from "@/lib/records/documents";

// ── PATCH /api/v1/hr/staff-files/:id/documents/:documentId ──────────────────
// Withdraw a document, with a reason. It stays stored and listed, and no longer opens.
// MODULE_HR update.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; documentId: string }> }) {
  try {
    const { id, documentId } = await params;
    const opened = await openStaffFile(id);
    if (!opened.ok) return opened.response;
    const { access, viewer, staffMemberId } = opened;
    if (!canManageFile(viewer)) return leaveError("forbidden", 403);
    if (!UUID_RE.test(documentId)) return leaveError("not_found", 404);
    const parsed = parseDocumentRemoval(await request.json().catch(() => null));
    if (!parsed.ok) return leaveError(parsed.error, 400);

    const where = { id: documentId, tenantId: access.tenantId, staffMemberId };
    const removed = await prisma.staffDocument.updateMany({ where: { ...where, removedAt: null }, data: { removedAt: new Date(), removedById: access.userId, removeReason: parsed.value.reason } });
    if (removed.count === 0) {
      const exists = await prisma.staffDocument.findFirst({ where, select: { id: true } });
      return exists ? leaveError("already_removed", 409) : leaveError("not_found", 404);
    }
    await auditStaffFile(request, access, "staff_document_removed", staffMemberId, documentId, { reason: parsed.value.reason });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PATCH /api/v1/hr/staff-files/:id/documents/:documentId]", error);
    return leaveError("server_error", 500);
  }
}
