import prisma from "@/lib/prisma";
import { computeRma3Report } from "@/lib/reports/rma3";
import { rmaStatusOf } from "@/lib/rma/assignments";
import { submitDataValueSet, fetchDataSetStructure } from "./client";
import { decryptSecret } from "./crypto";
import { getDhis2Config } from "./config";
import { buildDataValues, buildDataValueSet, chunk, isMonthlyPeriod, mappingCoverage, type Rma3Mapping } from "./rma3-export";
import { proposeMappings } from "./rma3-mapping";
import { flattenRma3Report } from "./rma3-values";
import type { Dhis2Conflict, Dhis2ImportCount } from "./types";

// Server side of the RMA3 → DHIS2 export (file or API). The report is recomputed from the
// registers on every call, scoped to the facility of the session: nothing the browser sends
// decides which figures are exported.

// DHIS2 accepts large payloads, but some servers cap the body: send by chunks.
const PUSH_CHUNK_SIZE = 1000;
const MAX_REPORTED_CONFLICTS = 50;

export class Rma3ExportError extends Error {
  constructor(public readonly code: string, public readonly status = 400) {
    super(code);
  }
}

export function assertPeriod(period: unknown): string {
  if (typeof period !== "string" || !isMonthlyPeriod(period)) throw new Rma3ExportError("invalid_period");
  return period;
}

// The RMA3 leaves MedCare (API or file) only for a facility that files the RMA3 that month: for
// another form, or as long as the form is not chosen, its figures would be reported as something
// they are not. The simulation is refused too: it would check them against the wrong data set.
export async function assertRma3Reportable(tenantId: string, period: string): Promise<void> {
  const { block } = await rmaStatusOf(tenantId, period);
  if (block) throw new Rma3ExportError(block, 409);
}

export async function loadRma3Mappings(tenantId: string): Promise<Rma3Mapping[]> {
  const rows = await prisma.dhis2Rma3Mapping.findMany({ where: { tenantId }, select: { indicatorCode: true, tableKey: true, cellKey: true, dataElementId: true, categoryOptionComboId: true } });
  return rows;
}

// Everything a screen or an export needs about one month.
export async function buildRma3Export(tenantId: string, period: string) {
  const report = await computeRma3Report(tenantId, period);
  const { values, duplicates } = flattenRma3Report(report);
  const [mappings, config] = await Promise.all([loadRma3Mappings(tenantId), getDhis2Config(tenantId)]);
  const built = buildDataValues(values, mappings);
  return {
    period,
    // The monthly form of the month: a push needs it validated (locked), a file does not.
    manualStatus: report.manual.status,
    values,
    duplicates,
    mappings,
    dataValues: built.dataValues,
    unmapped: built.unmapped,
    collisions: built.collisions,
    coverage: mappingCoverage(values, mappings),
    target: config ? { dataSetId: config.dataSetId, orgUnitId: config.orgUnitId, baseUrl: config.baseUrl, hasCredentials: Boolean(config.username && config.encryptedPassword) } : null,
  };
}

export interface Rma3PushResult {
  ok: boolean;
  dryRun: boolean;
  sent: number;
  chunks: number;
  importCount: Dhis2ImportCount;
  conflicts: Dhis2Conflict[];
  // Some values were stored (imported or updated) although DHIS2 rejected others: the month is
  // incomplete in DHIS2 and the send is reported as failed, so it is retried.
  partial: boolean;
  error?: string;
}

const AUDIT_CONFLICT_SAMPLE = 5;

// What the audit log keeps of a send, shared by the manual and the automatic circuits: the counts
// DHIS2 reported and a sample of its conflicts (error code + message: aggregate data, no patient),
// enough to diagnose a failure from the history without reading DHIS2's logs.
export function pushAuditDetail(push: Pick<Rma3PushResult, "importCount" | "conflicts" | "partial">) {
  return {
    importCount: push.importCount,
    conflicts: push.conflicts.length,
    partial: push.partial,
    conflictSample: push.conflicts.slice(0, AUDIT_CONFLICT_SAMPLE).map((c) => ({ errorCode: c.errorCode ?? null, property: c.property ?? null, value: (c.value ?? "").slice(0, 200) })),
  };
}

export async function pushRma3(tenantId: string, period: string, { dryRun }: { dryRun: boolean }): Promise<Rma3PushResult> {
  const config = await getDhis2Config(tenantId);
  if (!config || !config.baseUrl || !config.username || !config.encryptedPassword) throw new Rma3ExportError("dhis2_not_configured");
  if (!config.dataSetId || !config.orgUnitId) throw new Rma3ExportError("dhis2_target_missing");
  await assertRma3Reportable(tenantId, period);

  const built = await buildRma3Export(tenantId, period);
  // A month still being filled in is not final: only the simulation may run on it.
  if (!dryRun && built.manualStatus !== "validated") throw new Rma3ExportError("rma3_period_not_validated", 409);
  if (built.dataValues.length === 0) throw new Rma3ExportError("nothing_mapped");

  const credentials = { baseUrl: config.baseUrl, username: config.username, password: decryptSecret(config.encryptedPassword) };
  const total: Dhis2ImportCount = { imported: 0, updated: 0, ignored: 0, deleted: 0 };
  const conflicts: Dhis2Conflict[] = [];
  const parts = chunk(built.dataValues, PUSH_CHUNK_SIZE);

  for (const part of parts) {
    const payload = buildDataValueSet({ dataSetId: config.dataSetId, orgUnitId: config.orgUnitId, period, dataValues: part });
    const result = await submitDataValueSet(credentials, { dataSetId: payload.dataSet, orgUnitId: payload.orgUnit, period: payload.period, dataValues: payload.dataValues, dryRun });
    for (const k of ["imported", "updated", "ignored", "deleted"] as const) total[k] += result.importCount?.[k] ?? 0;
    for (const c of result.conflicts ?? []) if (conflicts.length < MAX_REPORTED_CONFLICTS) conflicts.push(c);
    if (!result.ok) {
      const partial = !dryRun && total.imported + total.updated > 0;
      return { ok: false, dryRun, sent: built.dataValues.length, chunks: parts.length, importCount: total, conflicts, partial, error: result.error ?? `DHIS2 responded with HTTP ${result.status}` };
    }
  }
  return { ok: true, dryRun, sent: built.dataValues.length, chunks: parts.length, importCount: total, conflicts, partial: false };
}

// Reads the national data set and proposes the mappings it can establish with certainty.
export async function proposeRma3Mappings(tenantId: string, period: string) {
  const config = await getDhis2Config(tenantId);
  if (!config || !config.baseUrl || !config.username || !config.encryptedPassword) throw new Rma3ExportError("dhis2_not_configured");
  if (!config.dataSetId) throw new Rma3ExportError("dhis2_target_missing");

  const [report, mappings, elements] = await Promise.all([
    computeRma3Report(tenantId, period),
    loadRma3Mappings(tenantId),
    fetchDataSetStructure({ baseUrl: config.baseUrl, username: config.username, password: decryptSecret(config.encryptedPassword) }, config.dataSetId),
  ]);
  const { values } = flattenRma3Report(report);
  return { elements: elements.length, ...proposeMappings(values, elements, mappings), cells: values.length };
}

export async function saveRma3Mappings(tenantId: string, userId: string, mappings: readonly Rma3Mapping[], source: "csv" | "dhis2" | "manual") {
  if (mappings.length === 0) return;
  // One statement: the whole file is applied or none of it (several thousand rows are too many for
  // one upsert each). The table's CHECK constraints re-validate every DHIS2 UID.
  await prisma.$executeRaw`
    INSERT INTO "tenant_template"."dhis2_rma3_mappings"
      ("id", "tenant_id", "indicator_code", "table_key", "cell_key", "data_element_id", "category_option_combo_id", "source", "updated_by_id", "updated_at")
    SELECT gen_random_uuid(), ${tenantId}::uuid, t.indicator_code, t.table_key, t.cell_key, t.data_element_id, NULLIF(t.coc, ''), ${source}, ${userId}::uuid, now()
    FROM unnest(
      ${mappings.map((m) => m.indicatorCode)}::text[],
      ${mappings.map((m) => m.tableKey)}::text[],
      ${mappings.map((m) => m.cellKey)}::text[],
      ${mappings.map((m) => m.dataElementId)}::text[],
      ${mappings.map((m) => m.categoryOptionComboId ?? "")}::text[]
    ) AS t(indicator_code, table_key, cell_key, data_element_id, coc)
    ON CONFLICT ("tenant_id", "indicator_code", "table_key", "cell_key") DO UPDATE SET
      "data_element_id" = EXCLUDED."data_element_id",
      "category_option_combo_id" = EXCLUDED."category_option_combo_id",
      "source" = EXCLUDED."source",
      "updated_by_id" = EXCLUDED."updated_by_id",
      "updated_at" = now()
  `;
}

export function rma3ErrorResponse(error: unknown): { code: string; status: number } {
  if (error instanceof Rma3ExportError) return { code: error.code, status: error.status };
  return { code: "export_failed", status: 500 };
}
