import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { recordAuditEvent, extractRequestMeta } from "@/lib/audit";
import { logisticsGuard } from "@/lib/logistics/guard";
import { parsePackaging } from "@/lib/logistics/input";
import { toQuantity } from "@/lib/stock/quantity";

// The article, only if it is one of this facility's.
const findArticle = (tenantId: string, id: string) =>
  prisma.medicationInventory.findFirst({ where: { id, tenantId, isActive: true }, select: { id: true, name: true } });

const notFound = () => NextResponse.json({ error: "Article not found", success: false }, { status: 404 });

// ── GET /api/v1/logistics/articles/:id/packagings ───────────────────────────
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await logisticsGuard("read");
    if (!guard.ok) return guard.response;
    const article = await findArticle(guard.tenantId, (await params).id);
    if (!article) return notFound();
    const packagings = await prisma.articlePackaging.findMany({
      where: { tenantId: guard.tenantId, itemId: article.id },
      orderBy: { unitsPerPackage: "asc" },
      select: { id: true, name: true, unitsPerPackage: true, isActive: true },
    });
    return NextResponse.json({ data: packagings.map((p) => ({ ...p, unitsPerPackage: toQuantity(p.unitsPerPackage) })), success: true });
  } catch (error) {
    console.error("[GET /api/v1/logistics/articles/[id]/packagings]", error);
    return NextResponse.json({ error: "Failed to fetch packagings", success: false }, { status: 500 });
  }
}

// ── POST /api/v1/logistics/articles/:id/packagings ──────────────────────────
// Body: { name, unitsPerPackage }. The size never changes afterwards: orders and receipts will
// refer to it. A wrong one is deactivated and replaced.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await logisticsGuard("create");
    if (!guard.ok) return guard.response;
    const article = await findArticle(guard.tenantId, (await params).id);
    if (!article) return notFound();

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid body", success: false }, { status: 400 });
    const parsed = parsePackaging(body as Record<string, unknown>);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error, code: parsed.error, success: false }, { status: 400 });

    let created;
    try {
      created = await prisma.articlePackaging.create({ data: { tenantId: guard.tenantId, itemId: article.id, ...parsed.value } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return NextResponse.json({ error: "packaging_name_taken", code: "packaging_name_taken", success: false }, { status: 409 });
      }
      throw error;
    }

    await recordAuditEvent({
      tenantId: guard.tenantId,
      actorId: guard.userId,
      actorType: "tenant_user",
      action: "logistics.packaging_create",
      resourceType: "article_packaging",
      resourceId: created.id,
      payload: { article: article.name, ...parsed.value },
      ...extractRequestMeta(request.headers),
    });

    return NextResponse.json({ data: { id: created.id, ...parsed.value, isActive: true }, success: true }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/v1/logistics/articles/[id]/packagings]", error);
    return NextResponse.json({ error: "Failed to create packaging", success: false }, { status: 500 });
  }
}
