import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { requireModulePermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { loadNoteViewer } from "@/lib/records/confidential-note-access";
import { canOpenDocument, parseDocumentRemoval } from "@/lib/records/documents";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const refuse = (code: string, status = 400) => NextResponse.json({ error: code, code, success: false }, { status });

// PATCH /api/v1/patients/:id/documents/:documentId — withdraws a document. Body: { reason }.
// Nothing is deleted: the file stays stored, the line stays listed with who withdrew it and
// why, and it can no longer be opened. A confidential document is withdrawn only by someone
// who may open it.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; documentId: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const permCheck = requireModulePermission(session, "MODULE_CORE_PATIENT", "update");
    if (!permCheck.ok) return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    const tenantId = session.user.tenantId;
    if (!tenantId) return refuse("facility_required", 403);
    const { id: patientId, documentId } = await params;
    if (!UUID_RE.test(patientId) || !UUID_RE.test(documentId)) return refuse("document_not_found", 404);

    const parsed = parseDocumentRemoval(await request.json().catch(() => null));
    if (!parsed.ok) return refuse(parsed.error);

    const document = await prisma.patientDocument.findFirst({ where: { id: documentId, tenantId, patientId }, select: { id: true, uploadedById: true, isConfidential: true } });
    if (!document) return refuse("document_not_found", 404);
    if (document.isConfidential && !canOpenDocument(document, await loadNoteViewer(session, tenantId))) return refuse("confidential_document", 403);

    const removed = await prisma.patientDocument.updateMany({
      where: { id: documentId, tenantId, patientId, removedAt: null },
      data: { removedAt: new Date(), removedById: session.user.id, removeReason: parsed.value.reason },
    });
    if (removed.count === 0) return refuse("already_removed", 409);

    await recordAuditEvent({
      tenantId,
      actorId: session.user.id,
      actorType: "tenant_user",
      action: "patient_document.remove",
      resourceType: "patient_document",
      resourceId: documentId,
      payload: { patientId, reason: parsed.value.reason },
      ...extractRequestMeta(request.headers),
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PATCH /api/v1/patients/:id/documents/:documentId]", error);
    return NextResponse.json({ error: "Failed to withdraw the document", success: false }, { status: 500 });
  }
}
