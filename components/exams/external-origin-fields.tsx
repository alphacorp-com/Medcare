"use client";

import { useTranslations } from "next-intl";
import { EXTERNAL_LIMITS } from "@/lib/exams/external";

// The "sent by an outside prescriber" part of an exam request form, shared by the laboratory
// and radiology (docs/adr/0016). The server checks it again (lib/exams/external).

export type ExternalOriginForm = { enabled: boolean; prescriber: string; facility: string };
export const EMPTY_EXTERNAL_ORIGIN: ExternalOriginForm = { enabled: false, prescriber: "", facility: "" };

const EXTERNAL_ERRORS = new Set(["invalid_external", "external_prescriber_required", "external_too_long", "external_with_stay"]);

// What to send as the request body's `external` field.
export function externalOriginBody(form: ExternalOriginForm) {
  return form.enabled ? { prescriber: form.prescriber, facility: form.facility || undefined } : undefined;
}

// The translated message of an error code of lib/exams/external, or null for another error.
export function useExternalOriginError() {
  const t = useTranslations("externalExam");
  return (code: unknown) => (typeof code === "string" && EXTERNAL_ERRORS.has(code) ? t(`errors.${code}`) : null);
}

const inputClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-1 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400";
const labelClass = "text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1 block";

export function ExternalOriginFields({ value, onChange }: { value: ExternalOriginForm; onChange: (next: ExternalOriginForm) => void }) {
  const t = useTranslations("externalExam");
  return (
    <div className="space-y-3 rounded-md border border-slate-200 bg-white p-3">
      <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-700">
        <input type="checkbox" className="mt-0.5" checked={value.enabled} onChange={(e) => onChange({ ...value, enabled: e.target.checked })} />
        <span>
          <span className="font-semibold">{t("toggle")}</span>
          <span className="block text-[11px] text-slate-500">{t("toggle_hint")}</span>
        </span>
      </label>
      {value.enabled && (
        <>
          <div>
            <label className={labelClass} htmlFor="external-prescriber">{t("prescriber")}</label>
            <input id="external-prescriber" className={inputClass} required maxLength={EXTERNAL_LIMITS.prescriber} value={value.prescriber} onChange={(e) => onChange({ ...value, prescriber: e.target.value })} />
          </div>
          <div>
            <label className={labelClass} htmlFor="external-facility">{t("facility")}</label>
            <input id="external-facility" className={inputClass} maxLength={EXTERNAL_LIMITS.facility} value={value.facility} onChange={(e) => onChange({ ...value, facility: e.target.value })} />
          </div>
        </>
      )}
    </div>
  );
}

// Marks an external exam in a worklist; the outside prescriber shows on hover.
export function ExternalBadge({ exam }: { exam: { externalPrescriber?: string | null; externalFacility?: string | null } }) {
  const t = useTranslations("externalExam");
  if (!exam.externalPrescriber) return null;
  const title = exam.externalFacility ? `${exam.externalPrescriber} (${exam.externalFacility})` : exam.externalPrescriber;
  return <span title={title} className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-violet-800">{t("badge")}</span>;
}
