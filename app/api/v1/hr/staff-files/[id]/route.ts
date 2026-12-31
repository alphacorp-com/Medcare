import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { leaveError } from "@/lib/hr/leave-access";
import { canEditContact, parseContact } from "@/lib/hr/staff-file";
import { auditStaffFile, loadStaffFile, openStaffFile } from "@/lib/hr/staff-file-service";

type Params = { params: Promise<{ id: string }> };

// ── GET /api/v1/hr/staff-files/:id ──────────────────────────────────────────
// One file: one's own, or any with MODULE_HR read.
export async function GET(_request: Request, { params }: Params) {
  try {
    const opened = await openStaffFile((await params).id);
    if (!opened.ok) return opened.response;
    const file = await loadStaffFile(opened.access.tenantId, opened.staffMemberId, opened.viewer);
    return file ? NextResponse.json({ success: true, data: file }) : leaveError("not_found", 404);
  } catch (error) {
    console.error("[GET /api/v1/hr/staff-files/:id]", error);
    return leaveError("server_error", 500);
  }
}

// ── PATCH /api/v1/hr/staff-files/:id ────────────────────────────────────────
// Phone and person to notify: the person themself or MODULE_HR update. The matricule is
// taken into account only from MODULE_HR update.
export async function PATCH(request: Request, { params }: Params) {
  try {
    const opened = await openStaffFile((await params).id);
    if (!opened.ok) return opened.response;
    const { access, viewer, staffMemberId } = opened;
    if (!canEditContact(viewer, staffMemberId)) return leaveError("forbidden", 403);
    const parsed = parseContact(await request.json().catch(() => null), { canSetMatricule: viewer.canUpdate });
    if (!parsed.ok) return leaveError(parsed.error, 400);

    await prisma.staffMember.updateMany({ where: { id: staffMemberId, tenantId: access.tenantId }, data: parsed.value });
    await auditStaffFile(request, access, "staff_contact_updated", staffMemberId, staffMemberId, { fields: Object.keys(parsed.value) });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PATCH /api/v1/hr/staff-files/:id]", error);
    return leaveError("server_error", 500);
  }
}
