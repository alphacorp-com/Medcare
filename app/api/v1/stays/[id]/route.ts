import { storedFields } from "@/lib/records/specialty-forms";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { requireModulePermission } from "@/lib/permissions";
import { vacatedBedData } from "@/lib/admissions/bed-cleaning";
import { loadHivResultAccess, redactConfidentialExams } from "@/lib/hiv/confidential-results";
import prisma from "@/lib/prisma";
import { notesForViewer } from "@/lib/records/confidential-note-access";
import { StayStatus, type TriageAcuity } from "@prisma/client";
import { isStayOpen } from "@/lib/nursing/administration";
import { isVitalEmergency, regularizeHospitalizationCharge, removeUnpaidCharge } from "@/lib/billing/paymentGate";
import { completeAppointmentForStay } from "@/lib/scheduling/appointments";
import { parseDiagnosisInput } from "@/lib/diagnoses/diagnosis-input";
import { diagnosisRows, resolveDiagnoses, type ResolvedDiagnosis } from "@/lib/diagnoses/diagnoses";
import { Prisma } from "@prisma/client";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { parseReferral, type ReferralInput } from "@/lib/transport/referral";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const toUuid = (v: unknown): string | null =>
  typeof v === "string" && UUID_RE.test(v) ? v : null;

const TERMINAL_STATUSES: StayStatus[] = ["discharged", "transferred", "deceased"];

// A pending (unpaid) hospitalisation loses its deposit charge; an admitted one has its
// deposit regularised to the days actually spent. Never throws: the discharge itself has
// already been saved — a billing failure is logged and fixable from the billing module.
async function settleHospitalizationOnLeave(
  stay: { hospitalizationStatus: string | null; hospitalizationBedId: string | null; hospitalizedAt: Date | null },
  stayId: string,
  leftAt: Date
) {
  try {
    if (stay.hospitalizationStatus === "awaiting_payment") {
      await removeUnpaidCharge("hospitalization", stayId);
      return null;
    }
    if (stay.hospitalizationStatus !== "admitted" || !stay.hospitalizedAt) return null;

    const bed = stay.hospitalizationBedId
      ? await prisma.bed.findUnique({ where: { id: stay.hospitalizationBedId }, select: { roomTypeId: true } })
      : null;
    const room = bed?.roomTypeId
      ? await prisma.referenceCatalogItem.findUnique({ where: { id: bed.roomTypeId }, select: { nameFr: true } })
      : null;
    return await regularizeHospitalizationCharge({
      stayId,
      roomLabel: room?.nameFr ?? null,
      hospitalizedAt: stay.hospitalizedAt,
      leftAt,
    });
  } catch (error) {
    console.error("[settleHospitalizationOnLeave] Failed to settle hospitalisation billing:", error);
    return null;
  }
}

const TRIAGE_ACUITIES: TriageAcuity[] = [
  "resuscitation",
  "emergent",
  "urgent",
  "less_urgent",
  "non_urgent",
];

// ── GET /api/v1/stays/:id ───────────────────────────────────────────────────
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

    const stay = await prisma.stay.findFirst({
      where: { id, tenantId: session.user.tenantId },
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            ipp: true,
            birthDate: true,
            gender: true,
            bloodGroup: true,
            allergies: true,
            chronicConditions: true,
          },
        },
        medicalRecords: {
          orderBy: { createdAt: "desc" },
        },
        // Coded diagnoses recorded on this stay (consultation, discharge, cause of death).
        diagnoses: {
          orderBy: { recordedAt: "asc" },
          select: { id: true, icd10Code: true, label: true, kind: true, context: true, isNewCase: true, isSuspected: true, recordedAt: true },
        },
        prescriptions: {
          orderBy: { prescribedAt: "desc" },
        },
        // Specialty forms filled on this stay, voided ones left out (the Forms tab lists them all).
        referrals: { orderBy: { referredAt: "asc" }, include: { trips: { where: { cancelledAt: null }, select: { id: true, departedAt: true, returnedAt: true, ambulance: { select: { plate: true, label: true } } } } } },
        specialtyForms: {
          where: { voidedAt: null },
          orderBy: { createdAt: "asc" },
          select: { id: true, templateName: true, fields: true, values: true, authorId: true, createdAt: true },
        },
        // Doses given, refused or not given on this stay (voided entries included, flagged).
        medicationAdministrations: {
          orderBy: { administeredAt: "desc" },
        },
        examRequests: {
          orderBy: { requestedAt: "desc" },
          include: { results: { orderBy: { createdAt: "desc" }, take: 1, include: { addenda: { orderBy: { createdAt: "asc" }, select: { id: true, text: true, authorId: true, createdAt: true } } } } },
        },
        vitalSigns: {
          orderBy: { recordedAt: "desc" },
          take: 1,
        },
      },
    });

    if (!stay) {
      return NextResponse.json(
        { error: "Stay not found", success: false },
        { status: 404 }
      );
    }

    const tenantId = session.user.tenantId;
    const [medicalAct, hospitalizationAct, hospitalizationBed, hospitalizationDepartment, authors] = await Promise.all([
      stay.medicalActCode
        ? prisma.medicalAct.findFirst({ where: { tenantId, code: stay.medicalActCode }, select: { code: true, nameFr: true, basePrice: true } })
        : null,
      stay.hospitalizationActCode
        ? prisma.medicalAct.findFirst({ where: { tenantId, code: stay.hospitalizationActCode }, select: { nameFr: true } })
        : null,
      stay.hospitalizationBedId
        ? prisma.bed.findFirst({ where: { tenantId, id: stay.hospitalizationBedId }, select: { code: true, label: true, roomTypeId: true } })
        : null,
      stay.hospitalizationDepartmentId
        ? prisma.department.findFirst({ where: { tenantId, id: stay.hospitalizationDepartmentId }, select: { name: true } })
        : null,
      // Names for whoever wrote notes, prescribed, or performed/validated exams on this stay.
      prisma.tenantUser.findMany({
        where: {
          tenantId,
          id: {
            in: Array.from(new Set([
              ...stay.medicalRecords.map((record) => record.authorId),
              ...stay.prescriptions.map((rx) => rx.prescriberId),
              ...stay.medicationAdministrations.flatMap((dose) => [dose.recordedById, dose.voidedById]),
              ...stay.specialtyForms.map((form) => form.authorId),
              ...stay.referrals.flatMap((r) => [r.recordedById, r.feedbackById]),
              ...stay.examRequests.flatMap((exam) => [exam.prescriberId, exam.results[0]?.performerId, exam.results[0]?.validatedBy, ...(exam.results[0]?.addenda ?? []).map((a) => a.authorId)]),
              stay.attendingDoctorId,
            ].filter((userId): userId is string => Boolean(userId)))),
          },
        },
        select: { id: true, fullName: true },
      }),
    ]);
    const hospitalizationRoom = hospitalizationBed?.roomTypeId
      ? await prisma.referenceCatalogItem.findFirst({ where: { tenantId, id: hospitalizationBed.roomTypeId }, select: { nameFr: true } })
      : null;

    // HIV results only for lab staff, prescribers and MODULE_HIV (lib/hiv/confidential-results).
    const resultAccess = tenantId ? await loadHivResultAccess(session, tenantId) : { canSee: true, confidentialCodes: new Set<string>() };
    // Confidential notes without their text for those who may not read them.
    const medicalRecords = tenantId ? await notesForViewer(request, session, tenantId, stay.patientId, stay.medicalRecords) : [];
    return NextResponse.json({
      data: {
        ...stay,
        medicalRecords,
        specialtyForms: stay.specialtyForms.map((form) => ({ ...form, fields: storedFields(form.fields) })),
        examRequests: redactConfidentialExams(stay.examRequests, resultAccess),
        medicalAct: medicalAct ? { code: medicalAct.code, label: medicalAct.nameFr, price: Number(medicalAct.basePrice) } : null,
        hospitalization: stay.hospitalizationStatus
          ? {
              status: stay.hospitalizationStatus,
              // Room (salle) of the bed; older stays were billed through a medical act instead.
              actLabel: hospitalizationAct?.nameFr ?? hospitalizationRoom?.nameFr ?? stay.hospitalizationActCode,
              bedLabel: hospitalizationBed?.label ?? null,
              departmentName: hospitalizationDepartment?.name ?? null,
              requestedAt: stay.hospitalizationRequestedAt,
              hospitalizedAt: stay.hospitalizedAt,
            }
          : null,
        userNames: Object.fromEntries(authors.map((user) => [user.id, user.fullName])),
      },
      success: true,
    });
  } catch (error) {
    console.error("[GET /api/v1/stays/:id]", error);
    return NextResponse.json(
      { error: "Failed to fetch stay", success: false },
      { status: 500 }
    );
  }
}

// ── PATCH /api/v1/stays/:id ─────────────────────────────────────────────────
// Body: { status?, dischargeDate?, dischargeSummary?, bedId?, departmentId?, attendingDoctorId?,
//         dischargeDiagnoses?: [{ code, kind, isNewCase? }], causeOfDeath?: { code },
//         referral?: { facilityName, reason, transportMode, patientCondition? } }
// Ending a stay as "transferred" requires the referral: where the patient goes, why and how
// (docs/adr/0013).
// Ending a stay records its coded diagnoses: the principal discharge diagnosis is required
// for a hospitalized stay, and the cause of death for a death (RMA3 V.4 / V.5).
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const permCheck = requireModulePermission(session, "MODULE_CORE_PATIENT", "update");
    if (!permCheck.ok) {
      return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    }

    const { id } = await params;
    const body = await request.json();

    const {
      status,
      dischargeDate,
      dischargeSummary,
      bedId,
      departmentId,
      attendingDoctorId,
      triageAcuity,
      dischargeDiagnoses,
      causeOfDeath,
      referral,
    } = body;

    if (status !== undefined && !(Object.values(StayStatus) as string[]).includes(status)) {
      return NextResponse.json({ error: "Invalid status", success: false }, { status: 400 });
    }

    if (triageAcuity !== undefined && triageAcuity !== null && !TRIAGE_ACUITIES.includes(triageAcuity as TriageAcuity)) {
      return NextResponse.json({ error: "Invalid triageAcuity", success: false }, { status: 400 });
    }

    const existingStay = await prisma.stay.findFirst({
      where: { id, tenantId: session.user.tenantId },
      select: {
        id: true, patientId: true, bedId: true, departmentId: true, status: true, triagedAt: true, type: true, consultationStatus: true,
        hospitalizationStatus: true, hospitalizationBedId: true, hospitalizedAt: true,
      },
    });

    if (!existingStay) {
      return NextResponse.json(
        { error: "Stay not found", success: false },
        { status: 404 }
      );
    }
    // A closed stay is read-only: without this, a death could be turned back into a plain
    // discharge (or the stay reopened) while the patient record stays marked deceased.
    if (!isStayOpen(existingStay.status)) {
      return NextResponse.json({ error: "Stay is closed", code: "stay_closed", success: false }, { status: 409 });
    }

    // ── Resolve the target bed/department and whether the currently-assigned
    // bed needs to be released (bed changed, or the stay is ending) ─────────
    const newStatus: StayStatus = status !== undefined ? status : existingStay.status;
    const bedProvided = bedId !== undefined;
    const isEnding = TERMINAL_STATUSES.includes(newStatus);
    // Only the transition into a terminal status records diagnoses (re-saving a closed
    // stay doesn't duplicate them).
    const isClosing = isEnding && !TERMINAL_STATUSES.includes(existingStay.status);
    let closingDischargeDiagnoses: ResolvedDiagnosis[] = [];
    let closingCauseOfDeath: ResolvedDiagnosis | null = null;
    let closingReferral: ReferralInput | null = null;
    const referralTenantId = session.user.tenantId;
    if (isClosing && newStatus === "transferred") {
      const parsedReferral = parseReferral(referral, "outgoing");
      if (!parsedReferral.ok) {
        return NextResponse.json({ error: "Referral details required", code: parsedReferral.error, success: false }, { status: 400 });
      }
      closingReferral = parsedReferral.value;
      if (!referralTenantId) {
        return NextResponse.json({ error: "A facility account is required", success: false }, { status: 403 });
      }
    }
    if (isClosing) {
      const isHospitalized = existingStay.hospitalizationStatus === "admitted";
      const isDeath = newStatus === "deceased";
      const parsedDischarge = parseDiagnosisInput(dischargeDiagnoses, { principalRequired: isHospitalized && !isDeath });
      if (!parsedDischarge.ok) {
        return NextResponse.json({ error: "Invalid discharge diagnoses", code: parsedDischarge.error, success: false }, { status: 400 });
      }
      const parsedDeath = isDeath
        ? parseDiagnosisInput(causeOfDeath ? [{ ...causeOfDeath, kind: "principal" }] : undefined, { principalRequired: true })
        : { ok: true as const, value: [] };
      if (!parsedDeath.ok) {
        // A missing cause gets its own code so the UI does not talk about a "principal diagnosis".
        const code = parsedDeath.error === "principal_required" ? "cause_of_death_required" : parsedDeath.error;
        return NextResponse.json({ error: "Cause of death required", code, success: false }, { status: 400 });
      }
      const resolved = await resolveDiagnoses(session.user.tenantId, [...parsedDischarge.value, ...parsedDeath.value]);
      if (!resolved.ok) {
        return NextResponse.json(
          { error: "Unknown ICD-10 code", code: "unknown_code", codes: resolved.unknownCodes, success: false },
          { status: 400 }
        );
      }
      closingDischargeDiagnoses = resolved.value.slice(0, parsedDischarge.value.length);
      closingCauseOfDeath = resolved.value[parsedDischarge.value.length] ?? null;
    }
    let newBedId = bedProvided ? toUuid(bedId) : existingStay.bedId;
    if (isEnding) newBedId = null;
    const resolvedDepartmentId = departmentId !== undefined ? toUuid(departmentId) : existingStay.departmentId;

    const bedChanged = newBedId !== existingStay.bedId;
    // Only a hospitalised patient changes bed here (a ward transfer). Any other stay gets its
    // bed through hospitalisation (deposit, discharges page): POST /stays/:id/hospitalization.
    const isAdmitted = existingStay.hospitalizationStatus === "admitted";
    if (bedChanged && newBedId && !isAdmitted) {
      return NextResponse.json(
        { error: "A bed is assigned by hospitalising the patient", code: "bed_requires_hospitalization", success: false },
        { status: 409 }
      );
    }

    let newBedDepartmentId: string | null = null;
    if (newBedId) {
      const bed = await prisma.bed.findFirst({
        where: { id: newBedId, tenantId: session.user.tenantId },
      });
      if (!bed) {
        return NextResponse.json({ error: "Bed not found", success: false }, { status: 404 });
      }
      newBedDepartmentId = bed.departmentId;
      if (resolvedDepartmentId && resolvedDepartmentId !== bed.departmentId) {
        return NextResponse.json(
          { error: "Bed does not belong to the selected department", success: false },
          { status: 409 }
        );
      }
      if (bedChanged && bed.status !== "available") {
        return NextResponse.json({ error: "Bed is not available", success: false }, { status: 409 });
      }
    }

    // A patient re-triaged as a vital emergency while still waiting at the cashier goes
    // straight to the doctor — payment is collected afterwards (lib/billing/paymentGate.ts).
    const releaseForEmergency =
      existingStay.consultationStatus === "awaiting_payment" &&
      triageAcuity &&
      isVitalEmergency({ type: existingStay.type, triageAcuity: triageAcuity as TriageAcuity });

    const stay = await prisma.$transaction(async (tx) => {
      const updated = await tx.stay.update({
        where: { id },
        data: {
          ...(status !== undefined && { status }),
          ...(dischargeDate !== undefined && { dischargeDate: dischargeDate ? new Date(dischargeDate) : null }),
          ...(dischargeSummary !== undefined && { dischargeSummary }),
          ...((bedProvided || isEnding) && { bedId: newBedId }),
          ...(departmentId !== undefined && { departmentId: resolvedDepartmentId }),
          // A ward transfer moves the hospitalisation with it, so the discharges page shows
          // where the patient actually is. The daily price stays the one of the deposit.
          ...(bedChanged && newBedId && isAdmitted && {
            hospitalizationBedId: newBedId,
            hospitalizationDepartmentId: newBedDepartmentId,
          }),
          ...(attendingDoctorId !== undefined && { attendingDoctorId }),
          ...(triageAcuity !== undefined && { triageAcuity }),
          // Marks the start of the wait-for-doctor clock the first time acuity is known —
          // a later re-triage adjusts the acuity but must not reset this timestamp.
          ...(triageAcuity && !existingStay.triagedAt && { triagedAt: new Date() }),
          ...(releaseForEmergency && { consultationStatus: "waiting" }),
          // Leaving before the hospitalisation was paid: drop the pending request.
          ...(isEnding && existingStay.hospitalizationStatus === "awaiting_payment" && {
            hospitalizationStatus: null,
            hospitalizationBedId: null,
            hospitalizationDepartmentId: null,
          }),
        },
        include: {
          patient: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              ipp: true,
            },
          },
        },
      });

      // A patient leaving without a signed consultation note still closes the appointment.
      if (isEnding) {
        await completeAppointmentForStay(session.user.tenantId, id, tx);
      }

      if (isEnding && existingStay.hospitalizationStatus === "awaiting_payment" && existingStay.hospitalizationBedId) {
        await tx.bed.updateMany({
          where: { id: existingStay.hospitalizationBedId, currentStayId: id, status: "reserved" },
          data: { status: "available", currentStayId: null },
        });
      }

      if (bedChanged) {
        if (existingStay.bedId) {
          await tx.bed.updateMany({
            where: { id: existingStay.bedId, tenantId: session.user.tenantId, currentStayId: id },
            // The patient lay in it: it waits for cleaning before the next admission.
            data: vacatedBedData(),
          });
        }
        if (newBedId) {
          const occupied = await tx.bed.updateMany({
            where: { id: newBedId, tenantId: session.user.tenantId, status: "available" },
            data: { status: "occupied", currentStayId: id },
          });
          if (occupied.count !== 1) {
            throw new Error("BED_CONFLICT");
          }
        }
      }

      if (isClosing) {
        const recordedAt = updated.dischargeDate ?? new Date();
        const base = { tenantId: session.user.tenantId, patientId: existingStay.patientId, stayId: id, recordedById: session.user.id, recordedAt };
        const rows = [
          ...diagnosisRows(closingDischargeDiagnoses, { ...base, context: "discharge" }),
          ...(closingCauseOfDeath ? diagnosisRows([closingCauseOfDeath], { ...base, context: "death" }) : []),
        ];
        if (rows.length > 0) await tx.diagnosis.createMany({ data: rows });
        if (closingReferral && referralTenantId) {
          await tx.patientReferral.create({
            data: { ...closingReferral, tenantId: referralTenantId, patientId: existingStay.patientId, stayId: id, direction: "outgoing", referredAt: recordedAt, recordedById: session.user.id },
          });
        }
        // A death on the ward is the patient's death: the record follows the stay.
        if (newStatus === "deceased") {
          await tx.patient.update({
            where: { id: existingStay.patientId },
            data: { isDeceased: true, deceasedAt: recordedAt },
          });
        }
      }

      return updated;
    });

    // Leaving the hospital settles the hospitalisation bill — only on the transition into a
    // terminal status, so re-saving a discharged stay never regularises twice.
    const isLeaving = isClosing;
    if (closingReferral) {
      await recordAuditEvent({
        tenantId: session.user.tenantId,
        actorId: session.user.id,
        actorType: "tenant_user",
        action: "referral.outgoing_create",
        resourceType: "patient_referral",
        resourceId: id,
        payload: { stayId: id, patientId: existingStay.patientId, facilityName: closingReferral.facilityName, transportMode: closingReferral.transportMode },
        ...extractRequestMeta(request.headers),
      });
    }
    const billing = isLeaving ? await settleHospitalizationOnLeave(existingStay, id, stay.dischargeDate ?? new Date()) : null;

    return NextResponse.json({ data: stay, billing, success: true });
  } catch (error) {
    // Two discharges of the same stay at once: the second one finds the referral already written.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "Stay already closed", code: "already_closed", success: false }, { status: 409 });
    }
    if (error instanceof Error && error.message === "BED_CONFLICT") {
      return NextResponse.json({ error: "Bed was just taken by another admission", success: false }, { status: 409 });
    }
    console.error("[PATCH /api/v1/stays/:id]", error);
    return NextResponse.json(
      { error: "Failed to update stay", success: false },
      { status: 500 }
    );
  }
}
