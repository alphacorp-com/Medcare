"use client";

import { useTranslations } from "next-intl";
import { format } from "date-fns";
import { Activity } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ageInYears, isMoreSevere, suggestTriage, type TriageVitals } from "@/lib/triage/suggest";
import type { TriageAcuity } from "./triage-badge";

type Raw = string | number | null | undefined;
const toNumber = (raw: Raw): number | null => {
  if (raw === null || raw === undefined || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
};

// Accepts the admission form (strings) and a saved reading (numbers, decimal strings) alike.
export function triageVitals(source: { bloodPressureSystolic: Raw; pulse: Raw; temperature: Raw; spo2: Raw } | null | undefined): TriageVitals {
  return {
    systolic: toNumber(source?.bloodPressureSystolic),
    pulse: toNumber(source?.pulse),
    temperature: toNumber(source?.temperature),
    spo2: toNumber(source?.spo2),
  };
}

// "The vital signs point to at least this level." Shown only when that level is above the one
// already chosen; the nurse applies it or not (docs/adr/0019). Renders nothing otherwise.
export function TriageSuggestionNote({
  vitals,
  birthDate,
  chosen,
  takenAt,
  onApply,
}: {
  vitals: TriageVitals;
  birthDate: string | null;
  chosen: TriageAcuity | null;
  // When the reading is not the one being typed: its date, so an old reading is not mistaken for a fresh one.
  takenAt?: string | null;
  onApply: (acuity: TriageAcuity) => void;
}) {
  const t = useTranslations("admissions");
  const ts = useTranslations("admissions.triage_suggestion");

  const birth = birthDate ? new Date(birthDate) : null;
  const age = birth && !Number.isNaN(birth.getTime()) ? ageInYears(birth, new Date()) : null;
  const suggestion = suggestTriage(vitals, age);
  if (!suggestion || !isMoreSevere(suggestion.acuity, chosen)) return null;

  return (
    <div className="rounded border border-orange-200 bg-orange-50 p-2.5" role="status">
      <div className="flex items-start gap-2">
        <Activity className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-orange-900">{ts("title", { level: t(suggestion.acuity) })}</p>
          <p className="mt-0.5 text-[11px] text-orange-900">
            {suggestion.reasons.map((reason) => ts(`reason_${reason.parameter}`, { value: reason.value })).join(" · ")}
          </p>
          {takenAt && <p className="mt-0.5 text-[10px] text-orange-800">{ts("taken_at", { at: format(new Date(takenAt), "dd/MM/yyyy HH:mm") })}</p>}
          <p className="mt-1 text-[10px] text-orange-800">{ts("disclaimer")}</p>
        </div>
        <Button type="button" size="sm" variant="outline" className="h-7 shrink-0 text-xs" onClick={() => onApply(suggestion.acuity)}>
          {ts("apply")}
        </Button>
      </div>
    </div>
  );
}
