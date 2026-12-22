import { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

// BC order, BR receipt, DP price request, DV supplier quote, DI internal request, CO consumption
// declaration, IV inventory, FF supplier invoice, PA supplier payment, EX accounting export.
export type DocumentKind = "BC" | "BR" | "DP" | "DV" | "DI" | "CO" | "IV" | "FF" | "PA" | "EX";

export const formatDocumentNumber = (kind: DocumentKind, year: number, sequence: number): string => `${kind}-${year}-${String(sequence).padStart(4, "0")}`;

// Next number of the facility for this kind and year (BC-2026-0001). One atomic upsert: two
// concurrent requests cannot read the same value, the second waits for the first to commit.
// Called inside the transaction of the document, so a rolled-back document gives its number back.
export async function nextDocumentNumber(tx: Tx, tenantId: string, kind: DocumentKind, at = new Date()): Promise<string> {
  const year = at.getUTCFullYear();
  const rows = await tx.$queryRaw<{ last: number }[]>(Prisma.sql`
    INSERT INTO "tenant_template"."document_sequences" (tenant_id, kind, year, last)
    VALUES (${tenantId}::uuid, ${kind}, ${year}, 1)
    ON CONFLICT (tenant_id, kind, year) DO UPDATE SET last = "tenant_template"."document_sequences".last + 1
    RETURNING last
  `);
  return formatDocumentNumber(kind, year, rows[0].last);
}
