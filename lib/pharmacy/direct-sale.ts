// Direct pharmacy sale (docs/adr/0017): articles sold over the counter without a prescription
// written in MedCare, to a registered patient or to an anonymous customer. Pure, unit-tested
// in direct-sale.test.ts.
//
// A sale is stored as a Prescription of kind "direct_sale", created already validated, so it
// follows the existing circuit: invoice, payment, then dispensing (FEFO), cancellation, refund.

import { MAX_LINE_QUANTITY, MAX_PRESCRIPTION_LINES } from "@/lib/stock/prescription-items";

// Why the pharmacist sells without an internal prescription. Recorded and audited: the
// decision to sell stays the pharmacist's.
export const SALE_BASES = ["external_prescription", "no_prescription"] as const;
export type SaleBasis = (typeof SALE_BASES)[number];

export const MAX_EXTERNAL_PRESCRIBER = 150;

export interface DirectSaleLine {
  inventoryId: string;
  quantity: number;
}

export interface DirectSale {
  // Null: anonymous customer.
  patientId: string | null;
  basis: SaleBasis;
  // Who wrote the outside prescription; null for a sale without one.
  externalPrescriber: string | null;
  lines: DirectSaleLine[];
}

export type DirectSaleError =
  | "invalid_body"
  | "invalid_patient"
  | "invalid_basis"
  | "external_prescriber_required"
  | "external_prescriber_too_long"
  | "no_lines"
  | "too_many_lines"
  | "invalid_line"
  | "invalid_quantity"
  | "duplicate_article";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function parseDirectSale(body: unknown): { ok: true; value: DirectSale } | { ok: false; error: DirectSaleError; index?: number } {
  if (!isRecord(body)) return { ok: false, error: "invalid_body" };

  const rawPatient = body.patientId;
  let patientId: string | null = null;
  if (rawPatient !== undefined && rawPatient !== null && rawPatient !== "") {
    if (typeof rawPatient !== "string" || !UUID_RE.test(rawPatient)) return { ok: false, error: "invalid_patient" };
    patientId = rawPatient.toLowerCase();
  }

  const basis = body.basis;
  if (typeof basis !== "string" || !(SALE_BASES as readonly string[]).includes(basis)) return { ok: false, error: "invalid_basis" };

  let externalPrescriber: string | null = null;
  if (basis === "external_prescription") {
    const name = typeof body.externalPrescriber === "string" ? body.externalPrescriber.replace(/\s+/g, " ").trim() : "";
    if (!name) return { ok: false, error: "external_prescriber_required" };
    if (name.length > MAX_EXTERNAL_PRESCRIBER) return { ok: false, error: "external_prescriber_too_long" };
    externalPrescriber = name;
  }

  if (!Array.isArray(body.lines) || body.lines.length === 0) return { ok: false, error: "no_lines" };
  if (body.lines.length > MAX_PRESCRIPTION_LINES) return { ok: false, error: "too_many_lines" };
  const lines: DirectSaleLine[] = [];
  const seen = new Set<string>();
  for (const [index, entry] of body.lines.entries()) {
    if (!isRecord(entry) || typeof entry.inventoryId !== "string" || !UUID_RE.test(entry.inventoryId)) return { ok: false, error: "invalid_line", index };
    const inventoryId = entry.inventoryId.toLowerCase();
    // Whole units only, as a number: "2" or 1.5 would not be what the stock counts.
    const quantity = entry.quantity;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_LINE_QUANTITY) return { ok: false, error: "invalid_quantity", index };
    // One line per article: the invoice line is keyed by sale and article.
    if (seen.has(inventoryId)) return { ok: false, error: "duplicate_article", index };
    seen.add(inventoryId);
    lines.push({ inventoryId, quantity });
  }
  return { ok: true, value: { patientId, basis: basis as SaleBasis, externalPrescriber, lines } };
}

export interface SaleArticle {
  id: string;
  name: string;
  isActive: boolean;
  unitPrice: number | null;
  articleType: string | null;
  vaccineAntigenCode: string | null;
}

export type SaleArticleError = "article_not_found" | "article_not_sellable" | "price_missing" | "insufficient_stock";

// Whether an article can be sold over the counter. Reagents and general supplies are not for
// patients; a vaccine leaves the stock through a vaccination, which feeds the immunisation
// records. An article without a sale price, or priced 0, would be given away: a free article
// is handed out on a prescription, not sold.
export function saleArticleError(article: SaleArticle | undefined, quantity: number, dispensable: number): SaleArticleError | null {
  if (!article || !article.isActive) return "article_not_found";
  if (article.vaccineAntigenCode || article.articleType === "reagent" || article.articleType === "supply") return "article_not_sellable";
  if (article.unitPrice === null || article.unitPrice <= 0) return "price_missing";
  if (dispensable < quantity) return "insufficient_stock";
  return null;
}

// Total of a sale, in the invoice's currency. Prices are Decimal(12,2): cents are summed as
// integers so that 3 × 33.35 is 100.05 and not 100.05000000000001.
export function saleTotal(lines: readonly { quantity: number; unitPrice: number }[]): number {
  return lines.reduce((sum, line) => sum + Math.round(line.unitPrice * 100) * line.quantity, 0) / 100;
}
