import { NextResponse } from "next/server";
import { leaveError } from "@/lib/hr/leave-access";
import { canManageFile } from "@/lib/hr/staff-file";
import { auditStaffFile, openStaffFile } from "@/lib/hr/staff-file-service";
import { removePhoto, savePhoto, servePhoto, type PhotoTarget } from "@/lib/photos-http";

type Params = { params: Promise<{ id: string }> };

// ── GET /api/v1/hr/staff-files/:id/photo ── a staff member's identity photo (docs/adr/0023)
// Whoever may see the staff file: the person themself, or MODULE_HR read.
export async function GET(request: Request, { params }: Params) {
  try {
    const opened = await openStaffFile((await params).id);
    if (!opened.ok) return opened.response;
    return await servePhoto(request, { tenantId: opened.access.tenantId, subjectType: "staff", subjectId: opened.staffMemberId });
  } catch (error) {
    console.error("[GET /api/v1/hr/staff-files/:id/photo]", error);
    return leaveError("server_error", 500);
  }
}

// Setting or removing the photo is for those who keep the files (MODULE_HR update): the photo
// goes on the staff card, so a person does not choose their own.
async function openToManage(params: Params["params"]) {
  const opened = await openStaffFile((await params).id);
  if (!opened.ok) return opened;
  if (!canManageFile(opened.viewer)) return { ok: false as const, response: leaveError("forbidden", 403) };
  const target: PhotoTarget = { tenantId: opened.access.tenantId, subjectType: "staff", subjectId: opened.staffMemberId };
  return { ok: true as const, access: opened.access, target };
}

// ── PUT /api/v1/hr/staff-files/:id/photo ── set or replace it
// Multipart form with `file`: JPEG or PNG recognised from its content, 512 KB at most.
export async function PUT(request: Request, { params }: Params) {
  try {
    const opened = await openToManage(params);
    if (!opened.ok) return opened.response;
    const saved = await savePhoto(request, opened.target, opened.access.userId);
    if (!saved.ok) return saved.response;
    await auditStaffFile(request, opened.access, "staff_photo_set", opened.target.subjectId, opened.target.subjectId, { replaced: saved.replaced, mimeType: saved.mimeType, sizeBytes: saved.sizeBytes });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PUT /api/v1/hr/staff-files/:id/photo]", error);
    return leaveError("server_error", 500);
  }
}

// ── DELETE /api/v1/hr/staff-files/:id/photo ── remove it
export async function DELETE(request: Request, { params }: Params) {
  try {
    const opened = await openToManage(params);
    if (!opened.ok) return opened.response;
    if (!(await removePhoto(opened.target))) return leaveError("no_photo", 404);
    await auditStaffFile(request, opened.access, "staff_photo_removed", opened.target.subjectId, opened.target.subjectId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[DELETE /api/v1/hr/staff-files/:id/photo]", error);
    return leaveError("server_error", 500);
  }
}
