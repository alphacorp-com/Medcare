import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { removeUnpaidCharge } from "@/lib/billing/paymentGate";
import { suggestInvoiceLines } from "@/lib/billing/suggestCharge";
import { parseDirectSale, saleArticleError, saleTotal, type SaleArticleError } from "@/lib/pharmacy/direct-sale";
import { loadDispensableStock } from "@/lib/stock/availability";
import { pharmacyGuard } from "@/lib/stock/pharmacy-guard";
import { isModuleActiveForTenant } from "@/lib/tenant-licensing";

const ARTICLE_ERROR_STATUS: Record<SaleArticleError, number> = {
  article_not_found: 404,
  article_not_sellable: 400,
  price_missing: 400,
  insufficient_stock: 409,
};

const fail = (code: string, status: number, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error: code, code, success: false, ...extra }, { status });

// ── POST /api/v1/pharmacy/direct-sales ── sell articles over the counter (docs/adr/0017)
// Body: { patientId?, basis: "external_prescription" | "no_prescription", externalPrescriber?,
//         lines: [{ inventoryId, quantity }] }
// Creates a prescription of kind "direct_sale", already validated, and bills it. It is then
// paid at the cashier and dispensed from the queue like any validated prescription
// (PATCH /api/v1/pharmacy/prescriptions/[id]/status): the stock only leaves at dispensing.
// Same right as validating and dispensing a prescription.
export async function POST(request: Request) {
  try {
    const guard = await pharmacyGuard("update");
    if (!guard.ok) return guard.response;
    const { tenantId, userId } = guard;

    const parsed = parseDirectSale(await request.json().catch(() => null));
    if (!parsed.ok) return fail(parsed.error, 400, parsed.index === undefined ? {} : { index: parsed.index });
    const sale = parsed.value;

    if (sale.patientId) {
      const patient = await prisma.patient.findFirst({ where: { id: sale.patientId, tenantId }, select: { id: true } });
      if (!patient) return fail("patient_not_found", 404);
    }

    // Articles of this facility only; names and prices come from the database, never the body.
    const articles = await prisma.medicationInventory.findMany({
      where: { tenantId, id: { in: sale.lines.map((line) => line.inventoryId) } },
      select: { id: true, name: true, unit: true, isActive: true, unitPrice: true, articleType: true, vaccineAntigenCode: true, storageLocationId: true },
    });
    const articleById = new Map(articles.map((a) => [a.id, { ...a, unitPrice: a.unitPrice === null ? null : Number(a.unitPrice) }]));
    const dispensable = await loadDispensableStock(tenantId, articles);
    for (const [index, line] of sale.lines.entries()) {
      const article = articleById.get(line.inventoryId);
      const error = saleArticleError(article, line.quantity, dispensable.get(line.inventoryId) ?? 0);
      if (error) return fail(error, ARTICLE_ERROR_STATUS[error], { index, article: article?.name ?? null });
    }
    const soldLines = sale.lines.map((line) => ({ ...line, article: articleById.get(line.inventoryId)! }));

    const billingActive = await isModuleActiveForTenant(tenantId, "MODULE_BILLING");
    const now = new Date();
    const rx = await prisma.prescription.create({
      data: {
        tenantId,
        patientId: sale.patientId,
        kind: "direct_sale",
        externalPrescriber: sale.externalPrescriber,
        // The seller: a direct sale has no prescriber in the facility.
        prescriberId: userId,
        status: "validated",
        validatedBy: userId,
        validatedAt: now,
        prescribedAt: now,
        items: soldLines.map(({ article, quantity }) => ({ drug: article.name, dosage: "", frequency: "", duration: "", inventoryId: article.id, quantity, unit: article.unit ?? undefined })),
      },
      select: { id: true },
    });

    // Same invoice-line key as a validated prescription ("<prescriptionId>:<articleId>"), so
    // the payment gate, the cancellation and the coverage rules apply unchanged.
    const billing = await suggestInvoiceLines(
      tenantId,
      sale.patientId,
      null,
      userId,
      soldLines.map(({ article, quantity }) => ({ sourceType: "pharmacy_dispensation" as const, sourceId: `${rx.id}:${article.id}`, description: article.name, quantity, feeCode: article.id })),
      (line) => articleById.get(line.feeCode)?.unitPrice ?? 0
    );

    // Billing never throws (it is a side effect of care elsewhere). For a sale it is the point:
    // without its invoice the articles could be dispensed unpaid, so the sale is withdrawn.
    if (billingActive && billing.length !== soldLines.length) {
      await prisma.prescription.updateMany({ where: { id: rx.id, tenantId, status: "validated" }, data: { status: "cancelled", notes: "[Annulée : facturation impossible]" } });
      // Lines that did get billed are taken back, so no invoice is left for a withdrawn sale.
      for (const { article } of soldLines) await removeUnpaidCharge("pharmacy_dispensation", `${rx.id}:${article.id}`);
      return fail("billing_failed", 500);
    }

    const invoiceId = billing[0]?.invoiceId ?? null;
    await recordAuditEvent({
      tenantId,
      actorId: userId,
      actorType: "tenant_user",
      action: "pharmacy.direct_sale",
      resourceType: "prescription",
      resourceId: rx.id,
      payload: { basis: sale.basis, externalPrescriber: sale.externalPrescriber, anonymous: sale.patientId === null, lines: soldLines.length, invoiceId },
      ...extractRequestMeta(request.headers),
    });

    return NextResponse.json(
      { data: { id: rx.id, invoiceId, total: saleTotal(soldLines.map(({ article, quantity }) => ({ quantity, unitPrice: article.unitPrice ?? 0 }))), billed: billingActive }, success: true },
      { status: 201 }
    );
  } catch (error) {
    console.error("[POST /api/v1/pharmacy/direct-sales]", error);
    return NextResponse.json({ error: "Failed to record the sale", success: false }, { status: 500 });
  }
}
