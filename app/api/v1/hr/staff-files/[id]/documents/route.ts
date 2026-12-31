import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import prisma from "@/lib/prisma";
import { leaveError } from "@/lib/hr/leave-access";
import { canManageFile, parseStaffDocumentUpload } from "@/lib/hr/staff-file";
import { auditStaffFile, openStaffFile } from "@/lib/hr/staff-file-service";
import { MAX_DOCUMENT_BYTES } from "@/lib/records/documents";

// ── POST /api/v1/hr/staff-files/:id/documents ───────────────────────────────
// Multipart form: file, title, category. PDF, JPEG or PNG only, recognised from the file's
// content; 4 MB at most (docs/adr/0011). MODULE_HR update.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const opened = await openStaffFile((await params).id);
    if (!opened.ok) return opened.response;
    const { access, viewer, staffMemberId } = opened;
    if (!canManageFile(viewer)) return leaveError("forbidden", 403);

    // Refused before the body is read when the announced size is already too large.
    const announced = Number(request.headers.get("content-length") ?? 0);
    if (announced > MAX_DOCUMENT_BYTES + 64 * 1024) return leaveError("file_too_large", 413);
    const form = await request.formData().catch(() => null);
    if (!form) return leaveError("invalid_body", 400);
    const file = form.get("file");
    if (!(file instanceof File)) return leaveError("file_required", 400);
    if (file.size > MAX_DOCUMENT_BYTES) return leaveError("file_too_large", 413);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const parsed = parseStaffDocumentUpload({ title: form.get("title"), category: form.get("category"), fileName: file.name }, bytes);
    if (!parsed.ok) return leaveError(parsed.error, parsed.error === "file_too_large" ? 413 : 400);

    const created = await prisma.staffDocument.create({
      data: { ...parsed.value, tenantId: access.tenantId, staffMemberId, sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), content: bytes, uploadedById: access.userId },
      select: { id: true, category: true, mimeType: true, sizeBytes: true },
    });
    await auditStaffFile(request, access, "staff_document_uploaded", staffMemberId, created.id, { category: created.category, mimeType: created.mimeType, sizeBytes: created.sizeBytes });
    return NextResponse.json({ success: true, data: { id: created.id } }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/v1/hr/staff-files/:id/documents]", error);
    return leaveError("server_error", 500);
  }
}
