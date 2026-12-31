import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { requireTenantAdmin } from "@/lib/permissions";
import { computeMapeReport } from "@/lib/reports/mape-data";
import { buildMapeDocument } from "@/lib/reports/mape-docx";
import { parseWeekPeriod, previousWeekPeriod } from "@/lib/reports/week";
import { recordAuditEvent, extractRequestMeta } from "@/lib/audit";

export const runtime = "nodejs";

// GET /api/v1/settings/reports/mape?period=YYYYWnn: the weekly epidemiological surveillance
// sheet (docs/adr/0025) as a Word document. Tenant administrators only; the tenant comes from the
// session, never from the request. Nothing is sent to DHIS2.
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const permCheck = requireTenantAdmin(session);
    if (!permCheck.ok) {
      return NextResponse.json({ error: permCheck.error }, { status: permCheck.status });
    }

    if (!session.user.tenantId) {
      return NextResponse.json({ error: "Tenant ID not found in session" }, { status: 400 });
    }

    const period = new URL(request.url).searchParams.get("period") ?? previousWeekPeriod();
    const week = parseWeekPeriod(period);
    // A week that has not started has nothing to report.
    if (!week || week.start.getTime() > Date.now()) {
      return NextResponse.json({ error: "invalid_period" }, { status: 400 });
    }

    const tenant = await prisma.tenant.findUnique({ where: { id: session.user.tenantId }, select: { slug: true } });
    if (!tenant) {
      return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
    }

    const data = await computeMapeReport(session.user.tenantId, period);
    if (!data) return NextResponse.json({ error: "invalid_period" }, { status: 400 });
    const buffer = await buildMapeDocument(data, {
      generatedByName: session.user.name ?? session.user.email ?? "-",
      generatedByEmail: session.user.email ?? "-",
    });
    // The sheet carries health data: who generated which week is logged.
    await recordAuditEvent({
      tenantId: session.user.tenantId,
      actorId: session.user.id,
      actorType: "tenant_user",
      action: "report.mape_generate",
      resourceType: "mape_report",
      resourceId: period,
      payload: { period },
      ...extractRequestMeta(request.headers),
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="Surveillance_MAPE_${tenant.slug}_${period}.docx"`,
        "Cache-Control": "no-cache, no-store, must-revalidate",
      },
    });
  } catch (error) {
    console.error("[GET /api/v1/settings/reports/mape]", error);
    return NextResponse.json({ error: "Failed to generate the surveillance report" }, { status: 500 });
  }
}
