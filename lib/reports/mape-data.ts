import prisma from "@/lib/prisma";
import { buildMapeRows, type MapeRow } from "@/lib/reports/mape";
import { MAPE_SECTION } from "@/lib/reports/mape-default";
import { computeIdentificationSection, type Rma3Identification } from "@/lib/reports/rma3";
import { loadRubrics } from "@/lib/reports/rma3-rubrics";
import { parseWeekPeriod, type WeekRange } from "@/lib/reports/week";

export interface MapeReportData {
  // ISO week "YYYYWnn".
  period: string;
  week: WeekRange;
  identification: Rma3Identification;
  rows: MapeRow[];
}

// The surveillance sheet of one ISO week, or null when the period is not a week. Every query is
// scoped to the tenant.
export async function computeMapeReport(tenantId: string, period: string): Promise<MapeReportData | null> {
  const week = parseWeekPeriod(period);
  if (!week) return null;
  const [rubrics, diagnoses, identification] = await Promise.all([
    loadRubrics(tenantId),
    prisma.diagnosis.findMany({
      where: {
        tenantId,
        recordedAt: { gte: week.start, lt: week.end },
        OR: [{ context: { in: ["consultation", "discharge"] }, isNewCase: true }, { context: "death" }],
      },
      select: { patientId: true, context: true, icd10Code: true, isNewCase: true, isSuspected: true },
    }),
    computeIdentificationSection(tenantId),
  ]);
  return { period, week, identification, rows: buildMapeRows(rubrics.filter((r) => r.section === MAPE_SECTION), diagnoses) };
}
