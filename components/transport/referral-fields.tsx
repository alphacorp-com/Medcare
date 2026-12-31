"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TRANSPORT_MODES } from "@/lib/transport/referral";

// Form fields of a referral (docs/adr/0013). The server checks everything again.

const REFERRAL_ERRORS = new Set([
  "referral_required", "referral_facility_required", "referral_reason_required", "transport_mode_required",
  "invalid_transport_mode", "invalid_referral_reason", "invalid_patient_condition", "invalid_referral", "already_closed",
]);

// Message for a referral error code of the stay routes; null when the code is not one.
export function useReferralErrorMessage() {
  const t = useTranslations("transport.errors");
  return useCallback((body: unknown): string | null => {
    const code = body && typeof body === "object" ? (body as { code?: unknown }).code : null;
    return typeof code === "string" && REFERRAL_ERRORS.has(code) ? t(code) : null;
  }, [t]);
}

// Admission: where the patient comes from, when another facility referred them. Optional.
export function ReferredFromFields({ facility, reason, onChange }: { facility: string; reason: string; onChange: (key: "referredFromFacility" | "referredFromReason", value: string) => void }) {
  const t = useTranslations("transport");
  return (
    <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50/60 p-3">
      <div className="space-y-1">
        <label htmlFor="referred-from-facility" className="text-[10px] font-bold uppercase text-slate-500">{t("referred_from")}</label>
        <Input id="referred-from-facility" value={facility} maxLength={150} placeholder={t("referred_from_placeholder")} onChange={(e) => onChange("referredFromFacility", e.target.value)} className="h-8 bg-white text-xs" />
        <p className="text-[10px] text-slate-500">{t("referred_from_hint")}</p>
      </div>
      {facility.trim() && (
        <div className="space-y-1">
          <label htmlFor="referred-from-reason" className="text-[10px] font-bold uppercase text-slate-500">{t("referral_reason")}</label>
          <Input id="referred-from-reason" value={reason} maxLength={500} onChange={(e) => onChange("referredFromReason", e.target.value)} className="h-8 bg-white text-xs" />
        </div>
      )}
    </div>
  );
}

// `referredFrom` of POST /api/v1/patients/:id/stays; undefined when the patient was not referred.
export function referredFromBody(form: { referredFromFacility: string; referredFromReason: string }) {
  const facilityName = form.referredFromFacility.trim();
  return facilityName ? { facilityName, reason: form.referredFromReason.trim() || undefined } : undefined;
}

// Discharge as "transferred": named inputs read by `outgoingReferralBody` from the form.
export function OutgoingReferralFields() {
  const t = useTranslations("transport");
  const labelClass = "text-xs font-bold uppercase text-slate-400 tracking-wider ml-1";
  const required = <span className="text-red-600">*</span>;
  return (
    <div className="space-y-4 rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
      <p className="text-[11px] text-amber-900">{t("outgoing_hint")}</p>
      <div className="space-y-2">
        <Label htmlFor="referralFacility" className={labelClass}>{t("destination_facility")} {required}</Label>
        <Input id="referralFacility" name="referralFacility" required minLength={2} maxLength={150} className="h-11 rounded-xl border-slate-200 bg-white" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="referralReason" className={labelClass}>{t("referral_reason")} {required}</Label>
        <Input id="referralReason" name="referralReason" required minLength={3} maxLength={500} className="h-11 rounded-xl border-slate-200 bg-white" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="referralTransport" className={labelClass}>{t("transport_mode")} {required}</Label>
        <select id="referralTransport" name="referralTransport" required defaultValue="" className="flex h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
          <option value="" disabled>{t("choose")}</option>
          {TRANSPORT_MODES.map((mode) => <option key={mode} value={mode}>{t(`mode_${mode}`)}</option>)}
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="referralCondition" className={labelClass}>{t("patient_condition")}</Label>
        <Input id="referralCondition" name="referralCondition" maxLength={500} placeholder={t("patient_condition_placeholder")} className="h-11 rounded-xl border-slate-200 bg-white" />
      </div>
    </div>
  );
}

// `referral` of PATCH /api/v1/stays/:id, read from the discharge form.
export function outgoingReferralBody(formData: FormData) {
  const text = (name: string) => {
    const raw = formData.get(name);
    return typeof raw === "string" && raw.trim() ? raw.trim() : undefined;
  };
  return { facilityName: text("referralFacility"), reason: text("referralReason"), transportMode: text("referralTransport"), patientCondition: text("referralCondition") };
}
