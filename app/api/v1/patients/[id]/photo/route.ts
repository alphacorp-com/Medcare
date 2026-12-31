import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { requireModulePermission } from "@/lib/permissions";
import { removePhoto, savePhoto, servePhoto, type PhotoTarget } from "@/lib/photos-http";
import prisma from "@/lib/prisma";
import type { ModuleAction } from "@/types/next-auth";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const refuse = (code: string, status: number) => NextResponse.json({ error: code, code, success: false }, { status });
type Params = { params: Promise<{ id: string }> };

// Signed in, with the given right on patient files, on a patient of the user's own facility.
async function open(params: Params["params"], action: ModuleAction) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return { ok: false as const, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const permCheck = requireModulePermission(session, "MODULE_CORE_PATIENT", action);
  if (!permCheck.ok) return { ok: false as const, response: NextResponse.json({ error: permCheck.error }, { status: permCheck.status }) };
  const tenantId = session.user.tenantId;
  if (!tenantId) return { ok: false as const, response: refuse("facility_required", 403) };
  const { id } = await params;
  const patient = UUID_RE.test(id) ? await prisma.patient.findFirst({ where: { id, tenantId }, select: { id: true } }) : null;
  if (!patient) return { ok: false as const, response: refuse("patient_not_found", 404) };
  const target: PhotoTarget = { tenantId, subjectType: "patient", subjectId: patient.id };
  return { ok: true as const, target, userId: session.user.id };
}

const audit = (request: Request, target: PhotoTarget, userId: string, action: string, payload: Record<string, unknown> = {}) =>
  recordAuditEvent({ tenantId: target.tenantId, actorId: userId, actorType: "tenant_user", action, resourceType: "patient", resourceId: target.subjectId, payload, ...extractRequestMeta(request.headers) });

// ── GET /api/v1/patients/:id/photo ── the patient's identity photo (docs/adr/0023)
// Read right on patient files. 404 when the patient has no photo.
export async function GET(request: Request, { params }: Params) {
  try {
    const opened = await open(params, "read");
    return opened.ok ? await servePhoto(request, opened.target) : opened.response;
  } catch (error) {
    console.error("[GET /api/v1/patients/:id/photo]", error);
    return refuse("server_error", 500);
  }
}

// ── PUT /api/v1/patients/:id/photo ── set or replace it
// Multipart form with `file`: JPEG or PNG recognised from its content, 512 KB at most.
// Update right on patient files.
export async function PUT(request: Request, { params }: Params) {
  try {
    const opened = await open(params, "update");
    if (!opened.ok) return opened.response;
    const saved = await savePhoto(request, opened.target, opened.userId);
    if (!saved.ok) return saved.response;
    await audit(request, opened.target, opened.userId, "patient_photo.set", { replaced: saved.replaced, mimeType: saved.mimeType, sizeBytes: saved.sizeBytes });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PUT /api/v1/patients/:id/photo]", error);
    return refuse("server_error", 500);
  }
}

// ── DELETE /api/v1/patients/:id/photo ── remove it
// Update right on patient files.
export async function DELETE(request: Request, { params }: Params) {
  try {
    const opened = await open(params, "update");
    if (!opened.ok) return opened.response;
    if (!(await removePhoto(opened.target))) return refuse("no_photo", 404);
    await audit(request, opened.target, opened.userId, "patient_photo.removed");
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[DELETE /api/v1/patients/:id/photo]", error);
    return refuse("server_error", 500);
  }
}
