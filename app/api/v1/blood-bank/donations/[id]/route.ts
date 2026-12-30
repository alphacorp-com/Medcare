import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { checkTransfusion } from "@/lib/blood-bank/compatibility";
import { parseBagUpdate } from "@/lib/blood-bank/input";
import { auditBlood, bloodError, requireBloodBankAccess } from "@/lib/blood-bank/route-auth";

// PATCH /api/v1/blood-bank/donations/[id]
// Body: { action: "label", product?, bloodGroup?, expiresAt? }   free in quarantine, then only to fill a blank
//     | { action: "tests", hivResult?, hbvResult?, hcvResult?, syphilisResult? }
//     | { action: "release" }                      quarantine → available (4 tests negative, group, not expired)
//     | { action: "crossmatch", recipientPatientId, result }     red cells and whole blood
//     | { action: "serve", at? }                   available → served
//     | { action: "transfuse", at?, recipientPatientId, derogation?, derogationReason? }
//     | { action: "destroy", at?, reason }
// A transfusion is refused (409, audited) when the bag does not suit the recipient: see
// lib/blood-bank/compatibility.ts. The update is conditional on the status and version read,
// so two concurrent actions cannot both apply.
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireBloodBankAccess("update");
  if (!guard.ok) return guard.response;
  const { access } = guard;
  const { id } = await context.params;
  const bag = await prisma.bloodDonation.findFirst({
    where: { id, tenantId: access.tenantId },
    select: {
      status: true, collectedAt: true, updatedAt: true, hivResult: true, hbvResult: true, hcvResult: true, syphilisResult: true,
      product: true, bloodGroup: true, expiresAt: true, crossmatchPatientId: true, crossmatchResult: true,
    },
  });
  if (!bag) return bloodError("not_found", 404);
  const parsed = parseBagUpdate(await request.json().catch(() => null), bag);
  if (!parsed.ok) return bloodError(parsed.error);
  const u = parsed.value;

  const recipient =
    u.action === "transfuse" || u.action === "crossmatch"
      ? await prisma.patient.findFirst({ where: { id: u.recipientPatientId, tenantId: access.tenantId }, select: { id: true, bloodGroup: true } })
      : null;
  if ((u.action === "transfuse" || u.action === "crossmatch") && !recipient) return bloodError("invalid_patient");

  let transfusion: { recipientBloodGroup: string | null; derogation: "rh_mismatch" | "emergency_unknown_group" | null; derogationReason: string | null } | null = null;
  if (u.action === "transfuse" && recipient) {
    const check = checkTransfusion({
      product: bag.product,
      bagGroup: bag.bloodGroup,
      recipientId: recipient.id,
      recipientGroup: recipient.bloodGroup,
      derogation: u.derogation,
      crossmatch: { patientId: bag.crossmatchPatientId, result: bag.crossmatchResult },
    });
    if (!check.ok) {
      await auditBlood(request, access, "blood_bank.transfusion_refused", "blood_donation", id, {
        code: check.error, product: bag.product, bagGroup: bag.bloodGroup, recipientPatientId: recipient.id, recipientGroup: recipient.bloodGroup,
      });
      return bloodError(check.error, 409);
    }
    transfusion = { recipientBloodGroup: recipient.bloodGroup, derogation: check.derogation, derogationReason: check.derogation ? u.derogationReason : null };
  }

  const data =
    u.action === "tests"
      ? u.results
      : u.action === "label"
        ? u.label
        : u.action === "crossmatch"
          ? { crossmatchPatientId: u.recipientPatientId, crossmatchResult: u.result, crossmatchAt: new Date(), crossmatchById: access.userId }
          : u.action === "release"
            ? { status: "available" as const }
            : u.action === "serve"
              ? { status: "served" as const, servedAt: u.at }
              : u.action === "transfuse"
                ? { status: "transfused" as const, transfusedAt: u.at, recipientPatientId: u.recipientPatientId, ...transfusion }
                : { status: "destroyed" as const, destroyedAt: u.at, destructionReason: u.reason };

  const updated = await prisma.bloodDonation.updateMany({ where: { id, tenantId: access.tenantId, status: bag.status, updatedAt: bag.updatedAt }, data });
  if (updated.count === 0) return bloodError("bag_changed", 409);
  const payload =
    u.action === "tests"
      ? { results: u.results }
      : u.action === "label"
        ? { fields: Object.keys(u.label) }
        : u.action === "crossmatch"
          ? { recipientPatientId: u.recipientPatientId, result: u.result }
          : u.action === "transfuse"
            ? { recipientPatientId: u.recipientPatientId, product: bag.product, bagGroup: bag.bloodGroup, ...transfusion }
            : {};
  await auditBlood(request, access, `blood_bank.donation_${u.action}`, "blood_donation", id, payload);
  return NextResponse.json({ data: await prisma.bloodDonation.findUnique({ where: { id } }) });
}
