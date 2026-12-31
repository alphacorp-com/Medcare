import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { Prisma } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { requireModulePermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { isStayOpen } from "@/lib/nursing/administration";
import { parseValues, storedFields } from "@/lib/records/specialty-forms";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const refuse = (code: string, status = 400, field?: string) => NextResponse.json({ error: code, code, field, success: false }, { status });

// GET /api/v1/stays/:id/forms — the specialty forms filled on this stay, latest first, voided
// ones included (flagged), with the names of their authors.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const permCheck = requireModulePermission(session, "MODULE_CORE_PATIENT", "read");
    if (!permCheck.ok) return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    const tenantId = session.user.tenantId;
    if (!tenantId) return refuse("facility_required", 403);
    const { id: stayId } = await params;
    if (!UUID_RE.test(stayId)) return refuse("stay_not_found", 404);

    const stay = await prisma.stay.findFirst({ where: { id: stayId, tenantId }, select: { id: true, status: true } });
    if (!stay) return refuse("stay_not_found", 404);
    const entries = await prisma.specialtyFormEntry.findMany({ where: { tenantId, stayId }, orderBy: { createdAt: "desc" } });
    const userIds = [...new Set(entries.flatMap((e) => [e.authorId, e.voidedById]).filter((id): id is string => Boolean(id)))];
    const users = userIds.length ? await prisma.tenantUser.findMany({ where: { tenantId, id: { in: userIds } }, select: { id: true, fullName: true } }) : [];
    return NextResponse.json({
      data: entries.map((e) => ({ ...e, fields: storedFields(e.fields) })),
      userNames: Object.fromEntries(users.map((u) => [u.id, u.fullName])),
      stayOpen: isStayOpen(stay.status),
      success: true,
    });
  } catch (error) {
    console.error("[GET /api/v1/stays/:id/forms]", error);
    return NextResponse.json({ error: "Failed to list the forms", success: false }, { status: 500 });
  }
}

// POST /api/v1/stays/:id/forms — fills a form from an active template of this facility.
// Body: { templateId, values: { <fieldId>: value } }. The values are checked against the
// template as it is stored now, and the form keeps a copy of those fields. The author is always
// the signed-in user.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const permCheck = requireModulePermission(session, "MODULE_CORE_PATIENT", "create");
    if (!permCheck.ok) return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    const tenantId = session.user.tenantId;
    if (!tenantId) return refuse("facility_required", 403);
    const { id: stayId } = await params;
    if (!UUID_RE.test(stayId)) return refuse("stay_not_found", 404);

    const stay = await prisma.stay.findFirst({ where: { id: stayId, tenantId }, select: { id: true, patientId: true, status: true } });
    if (!stay) return refuse("stay_not_found", 404);
    if (!isStayOpen(stay.status)) return refuse("stay_closed", 409);

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const templateId = body?.templateId;
    if (typeof templateId !== "string" || !UUID_RE.test(templateId)) return refuse("invalid_template");
    const template = await prisma.specialtyFormTemplate.findFirst({ where: { id: templateId, tenantId, isActive: true }, select: { id: true, name: true, fields: true } });
    if (!template) return refuse("invalid_template");

    const fields = storedFields(template.fields);
    const parsed = parseValues(fields, body?.values);
    if (!parsed.ok) return refuse(parsed.error, 400, parsed.field);

    const created = await prisma.specialtyFormEntry.create({
      data: {
        tenantId, patientId: stay.patientId, stayId: stay.id, templateId: template.id, templateName: template.name,
        fields: fields as unknown as Prisma.InputJsonValue, values: parsed.value, authorId: session.user.id,
      },
    });
    await recordAuditEvent({
      tenantId,
      actorId: session.user.id,
      actorType: "tenant_user",
      action: "specialty_form.entry_create",
      resourceType: "specialty_form_entry",
      resourceId: created.id,
      payload: { stayId: stay.id, patientId: stay.patientId, templateId: template.id, templateName: template.name },
      ...extractRequestMeta(request.headers),
    });
    return NextResponse.json({ data: created, success: true }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/v1/stays/:id/forms]", error);
    return NextResponse.json({ error: "Failed to save the form", success: false }, { status: 500 });
  }
}
