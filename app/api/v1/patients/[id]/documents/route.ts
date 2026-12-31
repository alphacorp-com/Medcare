import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { createHash } from "node:crypto";
import { authOptions } from "@/lib/auth";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { requireModulePermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { loadNoteViewer } from "@/lib/records/confidential-note-access";
import { canOpenDocument, MAX_DOCUMENT_BYTES, parseDocumentUpload } from "@/lib/records/documents";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const refuse = (code: string, status = 400) => NextResponse.json({ error: code, code, success: false }, { status });

// Everything but the file itself: the content is only ever read by the content route.
const METADATA = {
  id: true, patientId: true, stayId: true, title: true, category: true, fileName: true, mimeType: true, sizeBytes: true,
  isConfidential: true, uploadedById: true, createdAt: true, removedAt: true, removedById: true, removeReason: true,
} as const;

// GET /api/v1/patients/:id/documents[?stayId=] — documents of a patient's file, latest first,
// withdrawn ones included (flagged). A confidential document the viewer may not open is listed
// without its title nor file name (`hidden: true`), like a confidential note.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const permCheck = requireModulePermission(session, "MODULE_CORE_PATIENT", "read");
    if (!permCheck.ok) return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    const tenantId = session.user.tenantId;
    if (!tenantId) return refuse("facility_required", 403);
    const { id: patientId } = await params;
    const stayId = new URL(request.url).searchParams.get("stayId");
    if (!UUID_RE.test(patientId) || (stayId !== null && !UUID_RE.test(stayId))) return refuse("patient_not_found", 404);

    const patient = await prisma.patient.findFirst({ where: { id: patientId, tenantId }, select: { id: true } });
    if (!patient) return refuse("patient_not_found", 404);

    const documents = await prisma.patientDocument.findMany({
      where: { tenantId, patientId, ...(stayId ? { stayId } : {}) },
      orderBy: { createdAt: "desc" },
      select: METADATA,
    });
    const viewer = documents.some((d) => d.isConfidential) ? await loadNoteViewer(session, tenantId) : { userId: session.user.id, canReadConfidential: false };
    const userIds = [...new Set(documents.flatMap((d) => [d.uploadedById, d.removedById]).filter((id): id is string => Boolean(id)))];
    const users = userIds.length ? await prisma.tenantUser.findMany({ where: { tenantId, id: { in: userIds } }, select: { id: true, fullName: true } }) : [];

    return NextResponse.json({
      data: documents.map((d) => (canOpenDocument(d, viewer) ? { ...d, hidden: false } : { ...d, title: null, fileName: null, removeReason: null, hidden: true })),
      userNames: Object.fromEntries(users.map((u) => [u.id, u.fullName])),
      success: true,
    });
  } catch (error) {
    console.error("[GET /api/v1/patients/:id/documents]", error);
    return NextResponse.json({ error: "Failed to list the documents", success: false }, { status: 500 });
  }
}

// POST /api/v1/patients/:id/documents — multipart form: file, title, category, stayId?,
// isConfidential? ("true"). PDF, JPEG or PNG only, recognised from the file's content; 4 MB at
// most. The author is always the signed-in user.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const permCheck = requireModulePermission(session, "MODULE_CORE_PATIENT", "create");
    if (!permCheck.ok) return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    const tenantId = session.user.tenantId;
    if (!tenantId) return refuse("facility_required", 403);
    const { id: patientId } = await params;
    if (!UUID_RE.test(patientId)) return refuse("patient_not_found", 404);

    // Refused before the body is read when the announced size is already too large.
    const announced = Number(request.headers.get("content-length") ?? 0);
    if (announced > MAX_DOCUMENT_BYTES + 64 * 1024) return refuse("file_too_large", 413);

    const patient = await prisma.patient.findFirst({ where: { id: patientId, tenantId }, select: { id: true } });
    if (!patient) return refuse("patient_not_found", 404);

    const form = await request.formData().catch(() => null);
    if (!form) return refuse("invalid_body");
    const file = form.get("file");
    if (!(file instanceof File)) return refuse("file_required");
    if (file.size > MAX_DOCUMENT_BYTES) return refuse("file_too_large", 413);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const parsed = parseDocumentUpload({ title: form.get("title"), category: form.get("category"), isConfidential: form.get("isConfidential"), fileName: file.name }, bytes);
    if (!parsed.ok) return refuse(parsed.error, parsed.error === "file_too_large" ? 413 : 400);

    const rawStayId = form.get("stayId");
    let stayId: string | null = null;
    if (typeof rawStayId === "string" && rawStayId !== "") {
      // The stay must be one of this very patient in this facility.
      const stay = UUID_RE.test(rawStayId) ? await prisma.stay.findFirst({ where: { id: rawStayId, tenantId, patientId }, select: { id: true } }) : null;
      if (!stay) return refuse("invalid_stay");
      stayId = stay.id;
    }

    const created = await prisma.patientDocument.create({
      data: { ...parsed.value, tenantId, patientId, stayId, sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), content: bytes, uploadedById: session.user.id },
      select: METADATA,
    });
    await recordAuditEvent({
      tenantId,
      actorId: session.user.id,
      actorType: "tenant_user",
      action: "patient_document.upload",
      resourceType: "patient_document",
      resourceId: created.id,
      payload: { patientId, stayId, category: created.category, mimeType: created.mimeType, sizeBytes: created.sizeBytes, isConfidential: created.isConfidential },
      ...extractRequestMeta(request.headers),
    });
    return NextResponse.json({ data: { ...created, hidden: false }, success: true }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/v1/patients/:id/documents]", error);
    return NextResponse.json({ error: "Failed to store the document", success: false }, { status: 500 });
  }
}
