import { NextResponse } from "next/server";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import prisma from "@/lib/prisma";
import { parseFeedback } from "@/lib/transport/referral";
import { UUID_RE, refuse, transportGate } from "@/lib/transport/route";

// PATCH /api/v1/referrals/:id — records the counter-referral: what the facility the patient was
// sent to reported back. Body: { feedbackSummary, feedbackAt? }. Written once.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const gate = await transportGate("update");
    if (!gate.ok) return gate.response;
    const { id } = await params;
    if (!UUID_RE.test(id)) return refuse("referral_not_found", 404);

    const referral = await prisma.patientReferral.findFirst({ where: { id, tenantId: gate.tenantId }, select: { direction: true, referredAt: true, stayId: true } });
    if (!referral) return refuse("referral_not_found", 404);
    if (referral.direction !== "outgoing") return refuse("not_outgoing", 409);
    const parsed = parseFeedback(await request.json().catch(() => null), referral.referredAt);
    if (!parsed.ok) return refuse(parsed.error);

    const saved = await prisma.patientReferral.updateMany({
      where: { id, tenantId: gate.tenantId, feedbackAt: null },
      data: { ...parsed.value, feedbackById: gate.userId },
    });
    if (saved.count === 0) return refuse("feedback_exists", 409);

    await recordAuditEvent({
      tenantId: gate.tenantId,
      actorId: gate.userId,
      actorType: "tenant_user",
      action: "referral.feedback",
      resourceType: "patient_referral",
      resourceId: id,
      payload: { stayId: referral.stayId },
      ...extractRequestMeta(request.headers),
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[PATCH /api/v1/referrals/:id]", error);
    return NextResponse.json({ error: "Failed to record the feedback", success: false }, { status: 500 });
  }
}
