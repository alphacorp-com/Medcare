import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { requireTenantAdmin } from "@/lib/permissions";
import { previousMonthPeriod } from "@/lib/dhis2/indicators";
import { isMonthlyPeriod } from "@/lib/dhis2/rma3-export";
import { computeRma3Report, computeWeeklyActivityReport } from "@/lib/reports/rma3";
import { parseWeekPeriod } from "@/lib/reports/week";
import { buildRma3Document } from "@/lib/reports/rma3-docx";
import { recordAuditEvent, extractRequestMeta } from "@/lib/audit";

export const runtime = "nodejs";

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

    const { searchParams } = new URL(request.url);
    const period = searchParams.get("period") ?? previousMonthPeriod();
    // A month ("YYYYMM"): the RMA. An ISO week ("YYYYWnn"): the internal weekly report, never sent
    // to DHIS2 (docs/adr/0024). A week that has not started has nothing to report.
    const week = parseWeekPeriod(period);
    if (week ? week.start.getTime() > Date.now() : !isMonthlyPeriod(period)) {
      return NextResponse.json({ error: "invalid_period" }, { status: 400 });
    }

    const tenant = await prisma.tenant.findUnique({
      where: { id: session.user.tenantId },
      select: { slug: true },
    });
    if (!tenant) {
      return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
    }

    const data = week ? await computeWeeklyActivityReport(session.user.tenantId, period) : await computeRma3Report(session.user.tenantId, period);
    if (!data) return NextResponse.json({ error: "invalid_period" }, { status: 400 });
    const buffer = await buildRma3Document(data, {
      generatedByName: session.user.name ?? session.user.email ?? "-",
      generatedByEmail: session.user.email ?? "-",
    });
    // The report carries health data (HIV, hepatitis…): who generated which period is logged.
    await recordAuditEvent({
      tenantId: session.user.tenantId,
      actorId: session.user.id,
      actorType: "tenant_user",
      action: week ? "report.weekly_generate" : "report.rma3_generate",
      resourceType: week ? "weekly_activity_report" : "rma3_report",
      resourceId: period,
      payload: { period },
      ...extractRequestMeta(request.headers),
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${week ? "Rapport_hebdomadaire" : "RMA3"}_${tenant.slug}_${period}.docx"`,
        "Cache-Control": "no-cache, no-store, must-revalidate",
      },
    });
  } catch (error) {
    console.error("[GET /api/v1/settings/reports/rma3]", error);
    return NextResponse.json({ error: "Failed to generate RMA3 report" }, { status: 500 });
  }
}
