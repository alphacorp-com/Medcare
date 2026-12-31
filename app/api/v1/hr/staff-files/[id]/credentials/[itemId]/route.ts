import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { leaveError } from "@/lib/hr/leave-access";
import { UUID_RE } from "@/lib/hr/leave-http";
import { canManageFile, parseCredential, verifyRefusal } from "@/lib/hr/staff-file";
import { auditStaffFile, openStaffFile } from "@/lib/hr/staff-file-service";

type Params = { params: Promise<{ id: string; itemId: string }> };

// ── PATCH /api/v1/hr/staff-files/:id/credentials/:itemId ────────────────────
// `{ action: "verify" }`: the original was checked (MODULE_HR validate, never on one's own
// file). Anything else corrects the line (MODULE_HR update) and clears the verification,
// since what was checked is no longer what is written.
export async function PATCH(request: Request, { params }: Params) {
  try {
    const { id, itemId } = await params;
    const opened = await openStaffFile(id);
    if (!opened.ok) return opened.response;
    const { access, viewer, staffMemberId } = opened;
    if (!UUID_RE.test(itemId)) return leaveError("not_found", 404);
    const body: unknown = await request.json().catch(() => null);
    const where = { id: itemId, tenantId: access.tenantId, staffMemberId };

    if (typeof body === "object" && body !== null && (body as Record<string, unknown>).action === "verify") {
      const refusal = verifyRefusal(viewer, staffMemberId);
      if (refusal) return leaveError(refusal, 403);
      const verified = await prisma.staffCredential.updateMany({ where: { ...where, verifiedAt: null }, data: { verifiedById: access.userId, verifiedAt: new Date() } });
      if (verified.count === 0) {
        const exists = await prisma.staffCredential.findFirst({ where, select: { id: true } });
        return exists ? leaveError("already_verified", 409) : leaveError("not_found", 404);
      }
      await auditStaffFile(request, access, "staff_credential_verified", staffMemberId, itemId);
      return NextResponse.json({ success: true });
    }

    if (!canManageFile(viewer)) return leaveError("forbidden", 403);
    const parsed = parseCredential(body);
    if (!parsed.ok) return leaveError(parsed.error, 400);
    const updated = await prisma.staffCredential.updateMany({ where, data: { ...parsed.value, verifiedById: null, verifiedAt: null } });
    if (updated.count === 0) return leaveError("not_found", 404);
    await auditStaffFile(request, access, "staff_credential_saved", staffMemberId, itemId, { kind: parsed.value.kind, created: false });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PATCH /api/v1/hr/staff-files/:id/credentials/:itemId]", error);
    return leaveError("server_error", 500);
  }
}

// ── DELETE /api/v1/hr/staff-files/:id/credentials/:itemId ───────────────────
// Remove a line entered by mistake. MODULE_HR update; the audit trail keeps what it was.
export async function DELETE(request: Request, { params }: Params) {
  try {
    const { id, itemId } = await params;
    const opened = await openStaffFile(id);
    if (!opened.ok) return opened.response;
    const { access, viewer, staffMemberId } = opened;
    if (!canManageFile(viewer)) return leaveError("forbidden", 403);
    if (!UUID_RE.test(itemId)) return leaveError("not_found", 404);

    const where = { id: itemId, tenantId: access.tenantId, staffMemberId };
    const credential = await prisma.staffCredential.findFirst({ where, select: { kind: true, verifiedAt: true } });
    if (!credential) return leaveError("not_found", 404);
    await prisma.staffCredential.deleteMany({ where });
    await auditStaffFile(request, access, "staff_credential_deleted", staffMemberId, itemId, { kind: credential.kind, wasVerified: credential.verifiedAt !== null });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[DELETE /api/v1/hr/staff-files/:id/credentials/:itemId]", error);
    return leaveError("server_error", 500);
  }
}
