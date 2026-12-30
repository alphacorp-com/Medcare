import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { Prisma } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { requireModulePermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { isStayOpen, parseAdministration, recentDose, REPEAT_WINDOW_MINUTES } from "@/lib/nursing/administration";
import { lineDrugName, parseStoredLines } from "@/lib/stock/prescription-items";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const refuse = (code: string, status = 400, extra: Record<string, unknown> = {}) => NextResponse.json({ error: code, code, success: false, ...extra }, { status });

// POST /api/v1/stays/:id/administrations — records a dose given, refused or not given for one
// line of a prescription of this stay (docs/adr/0010).
// Body: { prescriptionId, lineIndex, status: given|refused|not_given, dose?, reason? (required
//         unless given), notes?, administeredAt? (ISO, default now), confirmRepeat? }
// The author is always the signed-in user. A dose given within 30 minutes of another one of the
// same line is refused (409 recent_dose) unless confirmRepeat is true. The stock is not touched:
// it leaves the pharmacy when the prescription is dispensed.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const permCheck = requireModulePermission(session, "MODULE_CORE_PATIENT", "create");
    if (!permCheck.ok) return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    const tenantId = session.user.tenantId;
    if (!tenantId) return refuse("facility_required", 403);
    const { id: stayId } = await params;

    const stay = await prisma.stay.findFirst({ where: { id: stayId, tenantId }, select: { id: true, patientId: true, status: true } });
    if (!stay) return refuse("stay_not_found", 404);
    if (!isStayOpen(stay.status)) return refuse("stay_closed", 409);

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const prescriptionId = body?.prescriptionId;
    if (typeof prescriptionId !== "string" || !UUID_RE.test(prescriptionId)) return refuse("invalid_prescription");
    // The prescription must be one of this very stay: another stay's or facility's is not found.
    const prescription = await prisma.prescription.findFirst({
      where: { id: prescriptionId, tenantId, stayId },
      select: { id: true, status: true, prescribedAt: true, items: true },
    });
    if (!prescription) return refuse("invalid_prescription");

    const parsed = parseAdministration(body, {
      prescriptionStatus: prescription.status,
      prescribedAt: prescription.prescribedAt,
      lines: parseStoredLines(prescription.items).map((line) => ({ drug: lineDrugName(line), dosage: String((line as { dosage?: unknown }).dosage ?? "") })),
    });
    if (!parsed.ok) return refuse(parsed.error);
    const { confirmRepeat, ...input } = parsed.value;

    const result = await prisma.$transaction(async (tx) => {
      // Two nurses recording the same line at once: one after the other, so the repeat check sees both.
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`medication_administrations:${prescription.id}:${input.lineIndex}`}))`);
      if (input.status === "given" && !confirmRepeat) {
        const windowMs = REPEAT_WINDOW_MINUTES * 60_000;
        const near = await tx.medicationAdministration.findMany({
          where: {
            tenantId, prescriptionId: prescription.id, lineIndex: input.lineIndex, status: "given", voidedAt: null,
            administeredAt: { gt: new Date(input.administeredAt.getTime() - windowMs), lt: new Date(input.administeredAt.getTime() + windowMs) },
          },
          select: { administeredAt: true },
        });
        const recent = recentDose(near.map((dose) => dose.administeredAt), input.administeredAt);
        if (recent) return { recent };
      }
      const created = await tx.medicationAdministration.create({
        data: { ...input, tenantId, patientId: stay.patientId, stayId: stay.id, prescriptionId: prescription.id, recordedById: session.user.id },
      });
      return { created };
    });
    if ("recent" in result) return refuse("recent_dose", 409, { lastGivenAt: result.recent });

    await recordAuditEvent({
      tenantId,
      actorId: session.user.id,
      actorType: "tenant_user",
      action: "nursing.administration_create",
      resourceType: "medication_administration",
      resourceId: result.created.id,
      payload: { stayId: stay.id, prescriptionId: prescription.id, lineIndex: input.lineIndex, status: input.status, repeatConfirmed: confirmRepeat && input.status === "given" },
      ...extractRequestMeta(request.headers),
    });
    return NextResponse.json({ data: result.created, success: true }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/v1/stays/:id/administrations]", error);
    return NextResponse.json({ error: "Failed to record the administration", success: false }, { status: 500 });
  }
}
