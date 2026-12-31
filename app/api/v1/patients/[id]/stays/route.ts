import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { requireModulePermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { withNextStayNumber } from "@/lib/stays/numbering";
import type { StayStatus, StayType, TriageAcuity } from "@prisma/client";
import { chargeAdmissionAct, isPaymentGateActive, isVitalEmergency } from "@/lib/billing/paymentGate";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { parseReferral } from "@/lib/transport/referral";

// Only accept valid UUIDs for FK fields; treat anything else as null
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const toUuid = (v: unknown): string | null =>
  typeof v === "string" && UUID_RE.test(v) ? v : null;

const toNumber = (v: unknown): number | null => {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const hasAnyVital = (v: Record<string, unknown> | undefined | null): boolean =>
  Boolean(v) && ["bloodPressureSystolic", "bloodPressureDiastolic", "pulse", "temperature", "weight", "height", "spo2"]
    .some((key) => toNumber(v![key]) !== null);

const STAY_STATUSES: StayStatus[] = [
  "pre_admission",
  "in_progress",
  "discharged",
  "transferred",
  "deceased",
];

const TRIAGE_ACUITIES: TriageAcuity[] = [
  "resuscitation",
  "emergent",
  "urgent",
  "less_urgent",
  "non_urgent",
];

// ── GET /api/v1/patients/:id/stays ────────────────────────────────────────────
// Query params:
//   status – optional StayStatus filter (pre_admission | in_progress | discharged | transferred | deceased)
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const permCheck = requireModulePermission(session, "MODULE_CORE_PATIENT", "read");
    if (!permCheck.ok) {
      return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    }

    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") as StayStatus | null;

    const patient = await prisma.patient.findFirst({
      where: { id, tenantId: session.user.tenantId },
      select: { id: true },
    });

    if (!patient) {
      return NextResponse.json(
        { error: "Patient not found", success: false },
        { status: 404 }
      );
    }

    const stays = await prisma.stay.findMany({
      where: {
        patientId: id,
        tenantId: session.user.tenantId,
        ...(status ? { status } : {}),
      },
      orderBy: { admissionDate: "desc" },
    });

    // departmentId / bedId / attendingDoctorId are plain columns without Prisma relations:
    // resolve their display names in three batched lookups, scoped to the tenant so a stray id
    // can never surface another facility's data.
    const tenantId = session.user.tenantId;
    const idsOf = (pick: (stay: (typeof stays)[number]) => string | null) =>
      [...new Set(stays.map(pick).filter((value): value is string => Boolean(value)))];
    const [departments, beds, doctors] = await Promise.all([
      prisma.department.findMany({ where: { tenantId, id: { in: idsOf((s) => s.departmentId) } }, select: { id: true, name: true } }),
      prisma.bed.findMany({ where: { tenantId, id: { in: idsOf((s) => s.bedId) } }, select: { id: true, label: true } }),
      prisma.tenantUser.findMany({ where: { tenantId, id: { in: idsOf((s) => s.attendingDoctorId) } }, select: { id: true, fullName: true } }),
    ]);
    const departmentNames = new Map(departments.map((d) => [d.id, d.name]));
    const bedLabels = new Map(beds.map((b) => [b.id, b.label]));
    const doctorNames = new Map(doctors.map((u) => [u.id, u.fullName]));

    const data = stays.map((stay) => ({
      ...stay,
      departmentName: stay.departmentId ? departmentNames.get(stay.departmentId) ?? null : null,
      bedLabel: stay.bedId ? bedLabels.get(stay.bedId) ?? null : null,
      doctorName: stay.attendingDoctorId ? doctorNames.get(stay.attendingDoctorId) ?? null : null,
    }));

    return NextResponse.json({ data, total: stays.length, success: true });
  } catch (error) {
    console.error("[GET /api/v1/patients/:id/stays]", error);
    return NextResponse.json(
      { error: "Failed to fetch stays", success: false },
      { status: 500 }
    );
  }
}

// ── POST /api/v1/patients/:id/stays ───────────────────────────────────────────
// Body (all Stay model writable fields):
//   type*         – StayType (emergency | scheduled | day_care | outpatient)
//   status        – StayStatus (default: in_progress)
//   admissionDate – ISO datetime (default: now)
//   admissionReason
//   dischargeDate – ISO datetime
//   dischargeSummary
//   pmsiCode
//   pmsiValidated  – boolean (default false)
//   departmentId   – UUID
//   bedId          – refused (400 bed_requires_hospitalization): see /stays/:id/hospitalization
//   attendingDoctorId – UUID
//   medicalActCode – MedicalAct.code billed at admission; required while billing is active,
//                    since that charge is what the patient pays before seeing the doctor
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const permCheck = requireModulePermission(session, "MODULE_CORE_PATIENT", "create");
    if (!permCheck.ok) {
      return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    }

    const { id } = await params;
    const body = await request.json();

    const {
      type,
      status,
      admissionDate,
      admissionReason,
      dischargeDate,
      dischargeSummary,
      pmsiCode,
      pmsiValidated,
      departmentId,
      bedId,
      attendingDoctorId,
      triageAcuity,
      vitals,
      medicalActCode,
      referredFrom,
    } = body;

    // A patient arriving referred by another facility (docs/adr/0013): optional, but checked
    // when given. Body: referredFrom: { facilityName, reason?, transportMode? }.
    const incoming = referredFrom === undefined || referredFrom === null ? null : parseReferral(referredFrom, "incoming");
    if (incoming && !incoming.ok) {
      return NextResponse.json({ error: "Invalid referral", code: incoming.error, success: false }, { status: 400 });
    }
    const referralTenantId = session.user.tenantId;
    if (incoming && !referralTenantId) {
      return NextResponse.json({ error: "A facility account is required", success: false }, { status: 403 });
    }

    // ── Validate required fields ───────────────────────────────────────────
    if (!type) {
      return NextResponse.json(
        { error: "type is required", success: false },
        { status: 400 }
      );
    }

    // Emergency admissions must be triaged; the field is otherwise not
    // applicable and left null (see NewAdmissionSheet — the picker is only
    // shown for type === "emergency").
    if (type === "emergency" && !TRIAGE_ACUITIES.includes(triageAcuity as TriageAcuity)) {
      return NextResponse.json(
        { error: "triageAcuity is required for emergency admissions", success: false },
        { status: 400 }
      );
    }
    const resolvedTriageAcuity: TriageAcuity | null =
      type === "emergency" ? (triageAcuity as TriageAcuity) : null;

    // Validate status enum if provided
    const resolvedStatus: StayStatus =
      status && STAY_STATUSES.includes(status as StayStatus)
        ? (status as StayStatus)
        : "in_progress";

    // ── Resolve the medical act — what the patient pays for before consultation ──
    const gateActive = await isPaymentGateActive(session.user.tenantId);
    const act = medicalActCode
      ? await prisma.medicalAct.findFirst({
          where: { tenantId: session.user.tenantId, code: String(medicalActCode), isActive: true },
        })
      : null;
    if (medicalActCode && !act) {
      return NextResponse.json(
        { error: `Medical act "${medicalActCode}" was not found or is inactive`, success: false },
        { status: 404 }
      );
    }
    const vitalEmergency = isVitalEmergency({ type: type as StayType, triageAcuity: resolvedTriageAcuity });
    if (gateActive && !act && !vitalEmergency) {
      return NextResponse.json(
        { error: "medicalActCode is required to admit a patient", success: false },
        { status: 400 }
      );
    }
    const awaitingPayment = gateActive && Boolean(act) && !vitalEmergency;

    // ── Verify parent patient belongs to this tenant ────────────────────────
    const patient = await prisma.patient.findFirst({
      where: { id, tenantId: session.user.tenantId },
      select: { id: true },
    });

    if (!patient) {
      return NextResponse.json(
        { error: "Patient not found", success: false },
        { status: 404 }
      );
    }

    // ── A bed is never assigned at admission: it goes through hospitalisation
    // (POST /api/v1/stays/:id/hospitalization), which bills the deposit and makes the stay
    // visible on the discharges page. Refused explicitly rather than silently ignored. ──
    if (bedId !== undefined && bedId !== null && bedId !== "") {
      return NextResponse.json(
        { error: "A bed is assigned by hospitalising the patient, not at admission", code: "bed_requires_hospitalization", success: false },
        { status: 400 }
      );
    }
    const resolvedDepartmentId = toUuid(departmentId);
    if (resolvedDepartmentId) {
      // A raw id from the browser: it must be one of this tenant's departments, otherwise a
      // client could link this stay to another tenant's department.
      const department = await prisma.department.findFirst({
        where: { id: resolvedDepartmentId, tenantId: session.user.tenantId },
      });
      if (!department) {
        return NextResponse.json({ error: "Department not found", success: false }, { status: 404 });
      }
    }

    // A raw FK like the department, so the same cross-tenant risk applies: verify the
    // attending doctor is actually one of this tenant's staff before storing it.
    const resolvedDoctorId = toUuid(attendingDoctorId);
    if (resolvedDoctorId) {
      const doctor = await prisma.tenantUser.findFirst({
        where: { id: resolvedDoctorId, tenantId: session.user.tenantId },
      });
      if (!doctor) {
        return NextResponse.json({ error: "Attending doctor not found", success: false }, { status: 404 });
      }
    }

    // ── Create. The stay number is per-tenant unique; withNextStayNumber re-runs the whole
    // transaction with the next number if a concurrent admission took it first ─────────
    const stay = await withNextStayNumber(session.user.tenantId, (stayNumber) => prisma.$transaction(async (tx) => {
      const created = await tx.stay.create({
        data: {
          tenantId: session.user.tenantId,
          patientId: id,
          stayNumber,
          type: type as StayType,
          status: resolvedStatus,
          admissionDate: admissionDate ? new Date(admissionDate) : new Date(),
          admissionReason: admissionReason || null,
          medicalActCode: act?.code ?? null,
          consultationStatus: awaitingPayment ? "awaiting_payment" : "waiting",
          dischargeDate: dischargeDate ? new Date(dischargeDate) : null,
          dischargeSummary: dischargeSummary || null,
          pmsiCode: pmsiCode || null,
          pmsiValidated: typeof pmsiValidated === "boolean" ? pmsiValidated : false,
          departmentId: resolvedDepartmentId,
          attendingDoctorId: resolvedDoctorId,
          triageAcuity: resolvedTriageAcuity,
          triagedAt: resolvedTriageAcuity ? new Date() : null,
          ...(hasAnyVital(vitals)
            ? {
                vitalSigns: {
                  create: {
                    tenantId: session.user.tenantId,
                    patientId: id,
                    recordedById: session.user.id,
                    bloodPressureSystolic: toNumber(vitals.bloodPressureSystolic),
                    bloodPressureDiastolic: toNumber(vitals.bloodPressureDiastolic),
                    pulse: toNumber(vitals.pulse),
                    temperature: toNumber(vitals.temperature),
                    weight: toNumber(vitals.weight),
                    height: toNumber(vitals.height),
                    spo2: toNumber(vitals.spo2),
                  },
                },
              }
            : {}),
        },
      });

      if (incoming?.ok && referralTenantId) {
        await tx.patientReferral.create({
          data: { ...incoming.value, tenantId: referralTenantId, patientId: id, stayId: created.id, direction: "incoming", referredAt: created.admissionDate, recordedById: session.user.id },
        });
      }

      return created;
    }));

    if (incoming?.ok) {
      await recordAuditEvent({
        tenantId: session.user.tenantId,
        actorId: session.user.id,
        actorType: "tenant_user",
        action: "referral.incoming_create",
        resourceType: "patient_referral",
        resourceId: stay.id,
        payload: { stayId: stay.id, patientId: id, facilityName: incoming.value.facilityName },
        ...extractRequestMeta(request.headers),
      });
    }

    const billing = act
      ? await chargeAdmissionAct({
          tenantId: session.user.tenantId,
          patientId: id,
          stayId: stay.id,
          act,
          performedById: session.user.id,
        })
      : null;

    // Billing may already have moved the stay on (a zero-priced act, or a billing failure),
    // so return its current consultationStatus rather than the one it was created with.
    const current = await prisma.stay.findUnique({ where: { id: stay.id } });

    return NextResponse.json({ data: current ?? stay, billing, success: true }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/v1/patients/:id/stays]", error);
    return NextResponse.json(
      { error: "Failed to create stay", success: false },
      { status: 500 }
    );
  }
}
