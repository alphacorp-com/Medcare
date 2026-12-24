// Codes of the articles (Logistics): several per article, one optionally tied to a packaging, unique
// within a facility. Unknown codes are learnt at the counter: whoever may update articles ties a
// scanned code to an article, and the next scan finds it.
import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { parseScan, type Scan } from "@/lib/logistics/barcode";
import { fail, type Result } from "@/lib/logistics/purchasing-input";
import { audit, ServicesError, type Actor } from "@/lib/logistics/services-core";
import { uuid } from "@/lib/stock/input";
import { toQuantity } from "@/lib/stock/quantity";

const SELECT = {
  id: true,
  code: true,
  createdAt: true,
  item: { select: { id: true, name: true, unit: true, isActive: true } },
  packaging: { select: { id: true, name: true, unitsPerPackage: true } },
} as const;

type Row = Prisma.ArticleBarcodeGetPayload<{ select: typeof SELECT }>;
const present = (row: Row) => ({ ...row, packaging: row.packaging && { ...row.packaging, unitsPerPackage: toQuantity(row.packaging.unitsPerPackage) } });

export type BarcodeInput = { itemId: string; packagingId: string | null; scan: Scan };

export function parseBarcode(body: Record<string, unknown>): Result<BarcodeInput> {
  const itemId = uuid(body.itemId);
  if (!itemId) return fail("invalid_article");
  const packagingId = body.packagingId === null || body.packagingId === undefined || body.packagingId === "" ? null : uuid(body.packagingId);
  if (packagingId === null && body.packagingId) return fail("invalid_article");
  const scan = typeof body.code === "string" ? parseScan(body.code) : null;
  if (!scan) return fail("invalid_barcode");
  return { ok: true, value: { itemId, packagingId, scan } };
}

export async function listBarcodes(tenantId: string, itemId: string) {
  const rows = await prisma.articleBarcode.findMany({ where: { tenantId, itemId }, select: SELECT, orderBy: { createdAt: "asc" } });
  return rows.map(present);
}

async function checkTarget(tenantId: string, itemId: string, packagingId: string | null) {
  const item = await prisma.medicationInventory.findFirst({ where: { id: itemId, tenantId }, select: { id: true } });
  if (!item) throw new ServicesError("article_not_found");
  if (packagingId && !(await prisma.articlePackaging.findFirst({ where: { id: packagingId, itemId, tenantId }, select: { id: true } }))) throw new ServicesError("packaging_not_found");
}

async function insert(actor: Actor, itemId: string, packagingId: string | null, code: string) {
  try {
    return await prisma.articleBarcode.create({ data: { tenantId: actor.tenantId, itemId, packagingId, code, createdById: actor.userId }, select: SELECT });
  } catch (error) {
    // The unique index decides between two simultaneous associations of the same code.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ServicesError("barcode_taken");
    throw error;
  }
}

export async function addBarcode(actor: Actor, input: BarcodeInput) {
  await checkTarget(actor.tenantId, input.itemId, input.packagingId);
  const row = await insert(actor, input.itemId, input.packagingId, input.scan.code);
  await audit(actor, "logistics.barcode.add", "ArticleBarcode", row.id, { itemId: input.itemId, packagingId: input.packagingId, code: row.code });
  return present(row);
}

export async function removeBarcode(actor: Actor, id: string) {
  const row = await prisma.articleBarcode.findFirst({ where: { id, tenantId: actor.tenantId }, select: { id: true, code: true, itemId: true } });
  if (!row) throw new ServicesError("barcode_not_found");
  await prisma.articleBarcode.delete({ where: { id: row.id } });
  await audit(actor, "logistics.barcode.remove", "ArticleBarcode", row.id, { itemId: row.itemId, code: row.code });
}

// What a scan points at in this facility: the parsed scan (lot, expiry…) and the article, if known.
export async function lookupBarcode(tenantId: string, raw: string) {
  const scan = parseScan(raw);
  if (!scan) return null;
  const row = await prisma.articleBarcode.findUnique({ where: { tenantId_code: { tenantId, code: scan.code } }, select: SELECT });
  return { scan, match: row ? present(row) : null };
}

// Internal label code: "MC" + 8 characters without look-alikes (no I, L, O, U, 0, 1).
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
export function newInternalCode(): string {
  return "MC" + Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}

// The article's internal code (made on first request), to print on its labels.
export async function internalCode(actor: Actor, itemId: string, packagingId: string | null) {
  await checkTarget(actor.tenantId, itemId, packagingId);
  const existing = await prisma.articleBarcode.findFirst({ where: { tenantId: actor.tenantId, itemId, packagingId, code: { startsWith: "MC" } }, select: SELECT, orderBy: { createdAt: "asc" } });
  if (existing && /^MC[2-9A-HJKMNP-TV-Z]{8}$/.test(existing.code)) return present(existing);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const row = await insert(actor, itemId, packagingId, newInternalCode());
      await audit(actor, "logistics.barcode.internal", "ArticleBarcode", row.id, { itemId, packagingId, code: row.code });
      return present(row);
    } catch (error) {
      if (!(error instanceof ServicesError && error.code === "barcode_taken")) throw error;
    }
  }
  throw new Error("Could not draw a free internal code");
}
