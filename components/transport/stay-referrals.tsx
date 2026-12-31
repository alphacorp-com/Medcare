"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { format } from "date-fns";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PDFPreviewModal } from "@/components/templates/PDFPreviewModal";
import type { ReferralSlipData } from "@/components/templates/ReferralTemplate";
import { usePdfBranding } from "@/components/templates/usePdfBranding";
import { ApiError, apiFetch } from "@/lib/api-client";
import { useAppStore } from "@/lib/store/useAppStore";
import type { StayDetail, StayReferral } from "@/app/[locale]/(dashboard)/(guarded)/stays/[id]/types";

// Referrals of a stay (docs/adr/0013): where the patient came from, where they were sent,
// the slip to print and the feedback received afterwards. Renders nothing without a referral.

const FEEDBACK_ERRORS = new Set(["feedback_required", "feedback_exists", "not_outgoing", "before_referral", "future_date"]);
const dateTime = (iso: string) => format(new Date(iso), "dd/MM/yyyy HH:mm");

export function StayReferrals({ stay, onChanged }: { stay: StayDetail; onChanged?: () => void }) {
  const t = useTranslations("transport");
  const tc = useTranslations("common");
  const canUpdate = useAppStore((state) => state.hasPermission)("MODULE_CORE_PATIENT", "update");
  const { facility, settings } = usePdfBranding();
  const [slip, setSlip] = useState<ReferralSlipData | null>(null);
  const [feedbackFor, setFeedbackFor] = useState<StayReferral | null>(null);
  const [summary, setSummary] = useState("");
  const [saving, setSaving] = useState(false);
  const referrals = stay.referrals ?? [];
  if (referrals.length === 0) return null;
  const names = stay.userNames ?? {};

  const buildSlip = (referral: StayReferral): ReferralSlipData => {
    const vitals = stay.vitalSigns?.[0];
    const vitalsLine = vitals
      ? [
          vitals.bloodPressureSystolic && vitals.bloodPressureDiastolic ? `${t("slip_bp")} ${vitals.bloodPressureSystolic}/${vitals.bloodPressureDiastolic}` : null,
          vitals.pulse ? `${t("slip_pulse")} ${vitals.pulse}` : null,
          vitals.temperature ? `${t("slip_temperature")} ${vitals.temperature} °C` : null,
          vitals.spo2 ? `SpO2 ${vitals.spo2} %` : null,
        ].filter(Boolean).join(" · ")
      : "";
    const diagnoses = (stay.diagnoses ?? []).map((d) => `${d.icd10Code} ${d.label}`).join("\n");
    const treatments = (stay.prescriptions ?? []).filter((rx) => rx.status !== "cancelled").flatMap((rx) => (rx.items ?? []).map((item) => [item.drug, item.dosage, item.frequency].filter(Boolean).join(" — "))).join("\n");
    const sections: [string, string][] = [
      [t("referral_reason"), referral.reason],
      [t("patient_condition"), referral.patientCondition ?? ""],
      [t("slip_vitals"), vitalsLine ? `${vitalsLine} (${dateTime(vitals!.recordedAt)})` : ""],
      [t("slip_diagnoses"), diagnoses],
      [t("slip_treatments"), treatments],
      [t("slip_summary"), stay.dischargeSummary ?? ""],
    ];
    return {
      title: t("slip_title"),
      number: stay.stayNumber,
      facts: [
        [t("slip_patient"), `${stay.patient.lastName} ${stay.patient.firstName}`],
        [t("slip_ipp"), stay.patient.ipp],
        [t("slip_birth"), `${format(new Date(stay.patient.birthDate), "dd/MM/yyyy")} · ${stay.patient.gender}`],
        [t("slip_blood_group"), stay.patient.bloodGroup ?? "—"],
        [t("destination_facility"), referral.facilityName],
        [t("slip_referred_at"), dateTime(referral.referredAt)],
        [t("transport_mode"), referral.transportMode ? t(`mode_${referral.transportMode}`) : "—"],
        [t("slip_admitted_at"), dateTime(stay.admissionDate)],
      ],
      sections: sections.filter(([, text]) => text.trim() !== ""),
      signatureLabel: t("slip_signature"),
      signedBy: names[referral.recordedById] ?? "",
    };
  };

  const saveFeedback = async () => {
    if (!feedbackFor) return;
    setSaving(true);
    try {
      await apiFetch(`/api/v1/referrals/${feedbackFor.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ feedbackSummary: summary }) });
      toast.success(t("feedback_saved"));
      setFeedbackFor(null);
      setSummary("");
      onChanged?.();
    } catch (error) {
      const code = error instanceof ApiError ? error.message : "";
      toast.error(FEEDBACK_ERRORS.has(code) ? t(`errors.${code}`) : t("errors.generic"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 md:p-5">
      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3">{t("referrals_title")}</div>
      <ul className="space-y-3">
        {referrals.map((referral) => {
          const outgoing = referral.direction === "outgoing";
          const Icon = outgoing ? ArrowUpRight : ArrowDownLeft;
          return (
            <li key={referral.id} className="text-xs">
              <div className="flex items-start gap-2">
                <Icon className={outgoing ? "mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" : "mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600"} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-medium uppercase tracking-tight text-slate-500">{outgoing ? t("referred_to") : t("referred_from")}</div>
                  <div className="font-bold text-slate-900">{referral.facilityName}</div>
                  <div className="text-[11px] text-slate-500">{dateTime(referral.referredAt)} · {names[referral.recordedById] ?? "—"}</div>
                  {referral.reason && <p className="mt-1 whitespace-pre-wrap text-slate-700">{referral.reason}</p>}
                  {referral.transportMode && <p className="mt-1 text-slate-600">{t("transport_mode")} : {t(`mode_${referral.transportMode}`)}</p>}
                  {referral.patientCondition && <p className="text-slate-600">{t("patient_condition")} : {referral.patientCondition}</p>}
                  {referral.trips.map((trip) => (
                    <p key={trip.id} className="text-slate-600">{t("trip_line", { ambulance: `${trip.ambulance.label} (${trip.ambulance.plate})`, at: dateTime(trip.departedAt) })}</p>
                  ))}
                  {referral.feedbackAt && (
                    <div className="mt-2 rounded-md border border-emerald-100 bg-emerald-50/60 p-2">
                      <div className="text-[10px] font-bold uppercase text-emerald-800">{t("feedback_title")} · {dateTime(referral.feedbackAt)}</div>
                      <p className="whitespace-pre-wrap text-emerald-900">{referral.feedbackSummary}</p>
                    </div>
                  )}
                  {outgoing && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" className="h-7 gap-1.5 text-[11px]" onClick={() => setSlip(buildSlip(referral))}>
                        <Printer className="h-3 w-3" aria-hidden />{t("print_slip")}
                      </Button>
                      {canUpdate && !referral.feedbackAt && (
                        <Button variant="outline" size="sm" className="h-7 text-[11px]" onClick={() => setFeedbackFor(referral)}>{t("record_feedback")}</Button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <PDFPreviewModal isOpen={Boolean(slip)} onClose={() => setSlip(null)} templateId="referral_slip" data={slip} facility={facility} settings={settings} fileName={`reference-${stay.stayNumber}`} />

      {feedbackFor && (
        <Dialog open onOpenChange={(open) => !open && setFeedbackFor(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader><DialogTitle>{t("feedback_dialog_title")}</DialogTitle></DialogHeader>
            <div className="space-y-2 text-xs">
              <p className="text-slate-500">{t("feedback_hint", { facility: feedbackFor.facilityName })}</p>
              <textarea value={summary} maxLength={2000} onChange={(e) => setSummary(e.target.value)} aria-label={t("feedback_title")} className="min-h-[110px] w-full rounded-md border border-slate-200 px-3 py-2 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400" />
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setFeedbackFor(null)} disabled={saving}>{tc("cancel")}</Button>
              <Button size="sm" disabled={saving || summary.trim().length < 3} onClick={saveFeedback}>{tc("save")}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
