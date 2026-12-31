// Database side of the datasets: what is read for an export or a series. Every query is
// limited to the facility and selects only the columns of the row types of datasets.ts —
// no name, IPP, phone, address or free text is ever loaded, so none can be written out.

import prisma from "@/lib/prisma";
import { AnalyticsError } from "@/lib/analytics/errors";
import type { ActivityRow, BillingRow, ConsumptionRow, DatasetId, DatasetRows, MorbidityRow } from "@/lib/analytics/datasets";
import { isInPeriod, queryBounds, type Period } from "@/lib/analytics/period";

// Above this, the request is refused rather than truncated: a partial file would pass for a
// complete one. A shorter period brings the volume back under the limit.
export const MAX_ROWS = 200_000;

function assertWithinLimit<R>(rows: R[]): R[] {
  if (rows.length > MAX_ROWS) throw new AnalyticsError("export_too_large", 413);
  return rows;
}

const PATIENT_FACTS = { id: true, birthDate: true, gender: true } as const;

export async function loadActivity(tenantId: string, period: Period): Promise<ActivityRow[]> {
  const stays = assertWithinLimit(
    await prisma.stay.findMany({
      where: { tenantId, admissionDate: queryBounds(period) },
      select: {
        id: true,
        admissionDate: true,
        dischargeDate: true,
        type: true,
        status: true,
        departmentId: true,
        hospitalizationDepartmentId: true,
        patient: { select: PATIENT_FACTS },
      },
      take: MAX_ROWS + 1,
    })
  );
  const departments = await prisma.department.findMany({ where: { tenantId }, select: { id: true, name: true } });
  const departmentName = new Map(departments.map((d) => [d.id, d.name]));

  return stays
    .filter((s) => isInPeriod(period, s.admissionDate))
    .map((s) => ({
      patientId: s.patient.id,
      birthDate: s.patient.birthDate,
      gender: s.patient.gender,
      stayId: s.id,
      admissionDate: s.admissionDate,
      dischargeDate: s.dischargeDate,
      type: s.type,
      status: s.status,
      // Where the patient was hospitalised, else where they were seen.
      department: departmentName.get(s.hospitalizationDepartmentId ?? s.departmentId ?? "") ?? null,
    }));
}

export async function loadMorbidity(tenantId: string, period: Period): Promise<MorbidityRow[]> {
  const diagnoses = assertWithinLimit(
    await prisma.diagnosis.findMany({
      where: { tenantId, recordedAt: queryBounds(period) },
      select: {
        stayId: true,
        recordedAt: true,
        icd10Code: true,
        context: true,
        kind: true,
        isNewCase: true,
        isSuspected: true,
        patient: { select: PATIENT_FACTS },
      },
      take: MAX_ROWS + 1,
    })
  );
  // The label of the catalogue, not Diagnosis.label: the catalogue is reference data.
  const catalogue = await prisma.icd10Code.findMany({ where: { tenantId }, select: { code: true, labelFr: true } });
  const labelOf = new Map(catalogue.map((c) => [c.code, c.labelFr]));

  return diagnoses
    .filter((d) => isInPeriod(period, d.recordedAt))
    .map((d) => ({
      patientId: d.patient.id,
      birthDate: d.patient.birthDate,
      gender: d.patient.gender,
      stayId: d.stayId,
      recordedAt: d.recordedAt,
      icd10Code: d.icd10Code,
      icd10Label: labelOf.get(d.icd10Code) ?? null,
      context: d.context,
      kind: d.kind,
      isNewCase: d.isNewCase,
      isSuspected: d.isSuspected,
    }));
}

export async function loadBilling(tenantId: string, period: Period): Promise<BillingRow[]> {
  const lines = assertWithinLimit(
    await prisma.patientInvoiceLine.findMany({
      where: {
        tenantId,
        createdAt: queryBounds(period),
        // A draft is not billed yet and a cancelled invoice never was. The invoice's own
        // facility is checked too: a line is only as trustworthy as its invoice.
        invoice: { tenantId, status: { notIn: ["draft", "cancelled"] } },
      },
      select: {
        createdAt: true,
        sourceType: true,
        amount: true,
        payerAmount: true,
        exemptionAmount: true,
        invoice: { select: { id: true, stayId: true, patient: { select: PATIENT_FACTS } } },
      },
      take: MAX_ROWS + 1,
    })
  );

  return lines
    .filter((l) => isInPeriod(period, l.createdAt))
    .map((l) => ({
      // Anonymous direct sale: one unknown customer per invoice.
      patientId: l.invoice.patient?.id ?? `anonymous-sale:${l.invoice.id}`,
      birthDate: l.invoice.patient?.birthDate ?? null,
      gender: l.invoice.patient?.gender ?? null,
      stayId: l.invoice.stayId,
      createdAt: l.createdAt,
      sourceType: l.sourceType,
      // Amounts are Decimal(14,2) in XAF: well within what a number holds exactly.
      amount: l.amount.toNumber(),
      payerAmount: l.payerAmount.toNumber(),
      exemptionAmount: l.exemptionAmount.toNumber(),
    }));
}

export async function loadConsumption(tenantId: string, period: Period): Promise<ConsumptionRow[]> {
  const movements = assertWithinLimit(
    await prisma.stockMovement.findMany({
      where: { tenantId, occurredAt: queryBounds(period) },
      select: {
        occurredAt: true,
        type: true,
        quantity: true,
        item: { select: { name: true, category: true, articleType: true, unit: true } },
      },
      take: MAX_ROWS + 1,
    })
  );

  return movements
    .filter((m) => isInPeriod(period, m.occurredAt))
    .map((m) => ({
      occurredAt: m.occurredAt,
      article: m.item.name,
      category: m.item.category,
      articleType: m.item.articleType,
      unit: m.item.unit,
      movementType: m.type,
      quantity: m.quantity.toNumber(),
    }));
}

export async function loadDataset(dataset: DatasetId, tenantId: string, period: Period): Promise<DatasetRows> {
  switch (dataset) {
    case "activity":
      return { dataset, rows: await loadActivity(tenantId, period) };
    case "morbidity":
      return { dataset, rows: await loadMorbidity(tenantId, period) };
    case "billing":
      return { dataset, rows: await loadBilling(tenantId, period) };
    case "consumption":
      return { dataset, rows: await loadConsumption(tenantId, period) };
  }
}
