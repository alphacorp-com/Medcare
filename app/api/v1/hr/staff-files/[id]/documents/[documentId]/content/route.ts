import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { leaveError } from "@/lib/hr/leave-access";
import { UUID_RE } from "@/lib/hr/leave-http";
import { isOwnFile } from "@/lib/hr/staff-file";
import { auditStaffFile, openStaffFile } from "@/lib/hr/staff-file-service";

// ── GET /api/v1/hr/staff-files/:id/documents/:documentId/content ────────────
// The file itself, and the only way to read it: the person whose file it is, or MODULE_HR
// read. A reading by someone else than the person is audited. A withdrawn document is no
// longer served.
export async function GET(request: Request, { params }: { params: Promise<{ id: string; documentId: string }> }) {
  try {
    const { id, documentId } = await params;
    const opened = await openStaffFile(id);
    if (!opened.ok) return opened.response;
    const { access, viewer, staffMemberId } = opened;
    if (!UUID_RE.test(documentId)) return leaveError("not_found", 404);

    // Access is decided on the metadata; the content is loaded only once it is granted.
    const where = { id: documentId, tenantId: access.tenantId, staffMemberId };
    const document = await prisma.staffDocument.findFirst({ where, select: { id: true, removedAt: true, mimeType: true, fileName: true } });
    if (!document) return leaveError("not_found", 404);
    if (document.removedAt) return leaveError("document_removed", 410);
    if (!isOwnFile(viewer, staffMemberId)) await auditStaffFile(request, access, "staff_document_read", staffMemberId, documentId);

    const stored = await prisma.staffDocument.findFirst({ where, select: { content: true } });
    if (!stored) return leaveError("not_found", 404);
    return new NextResponse(Buffer.from(stored.content), {
      headers: {
        // The type detected at upload (PDF, JPEG or PNG), never one announced by the uploader.
        "Content-Type": document.mimeType,
        "Content-Disposition": `inline; filename="${document.fileName}"`,
        "Content-Length": String(stored.content.length),
        "X-Content-Type-Options": "nosniff",
        // The strict Content-Security-Policy of this route (no script, sandbox) is set in
        // next.config.ts: a header set here would be replaced by the site-wide one.
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[GET /api/v1/hr/staff-files/:id/documents/:documentId/content]", error);
    return leaveError("server_error", 500);
  }
}
