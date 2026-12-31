import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { requireModulePermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { loadNoteViewer } from "@/lib/records/confidential-note-access";
import { canOpenDocument } from "@/lib/records/documents";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const refuse = (code: string, status: number) => NextResponse.json({ error: code, code, success: false }, { status });

// GET /api/v1/patients/:id/documents/:documentId/content — the file itself. The only way to
// read a stored file: signed-in user, same facility, read right on the patient file, and for a
// confidential document its author or a granted role (that reading is audited). A withdrawn
// document is no longer served.
export async function GET(request: Request, { params }: { params: Promise<{ id: string; documentId: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const permCheck = requireModulePermission(session, "MODULE_CORE_PATIENT", "read");
    if (!permCheck.ok) return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    const tenantId = session.user.tenantId;
    if (!tenantId) return refuse("facility_required", 403);
    const { id: patientId, documentId } = await params;
    if (!UUID_RE.test(patientId) || !UUID_RE.test(documentId)) return refuse("document_not_found", 404);

    // Access is decided on the metadata; the content is loaded only once it is granted.
    const document = await prisma.patientDocument.findFirst({
      where: { id: documentId, tenantId, patientId },
      select: { id: true, uploadedById: true, isConfidential: true, removedAt: true, mimeType: true, fileName: true },
    });
    if (!document) return refuse("document_not_found", 404);
    if (document.removedAt) return refuse("document_removed", 410);
    if (document.isConfidential) {
      if (!canOpenDocument(document, await loadNoteViewer(session, tenantId))) return refuse("confidential_document", 403);
      if (document.uploadedById !== session.user.id) {
        await recordAuditEvent({
          tenantId,
          actorId: session.user.id,
          actorType: "tenant_user",
          action: "patient_document.confidential_read",
          resourceType: "patient_document",
          resourceId: document.id,
          payload: { patientId },
          ...extractRequestMeta(request.headers),
        });
      }
    }
    const stored = await prisma.patientDocument.findFirst({ where: { id: documentId, tenantId, patientId }, select: { content: true } });
    if (!stored) return refuse("document_not_found", 404);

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
    console.error("[GET /api/v1/patients/:id/documents/:documentId/content]", error);
    return NextResponse.json({ error: "Failed to read the document", success: false }, { status: 500 });
  }
}
