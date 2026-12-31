"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ScanField } from "@/components/shared/scan-field";
import { ApiError, apiFetch } from "@/lib/api-client";
import { useRouter } from "@/i18n/routing";

// Reception desk: scan a patient card (or type the patient number) and land on the record.
// The server reads the code and looks the patient up in the user's own facility.

const KNOWN_CODES = new Set(["card_unreadable", "card_unknown", "too_many_lookups"]);

export function PatientCardScan() {
  const t = useTranslations("patients");
  const router = useRouter();

  const lookup = useMutation({
    mutationFn: (code: string) =>
      apiFetch<{ data: { id: string } }>("/api/v1/patients/card-lookup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) }),
    onSuccess: ({ data }) => router.push(`/patients/${data.id}`),
    onError: (error) => {
      // A permission refusal already comes as a full bilingual sentence.
      if (error instanceof ApiError && error.status === 403) return toast.error(error.message);
      toast.error(t(error instanceof ApiError && KNOWN_CODES.has(error.message) ? error.message : "card_lookup_failed"));
    },
  });

  return <ScanField label={t("scan_card")} onScan={(raw) => lookup.mutate(raw)} disabled={lookup.isPending} />;
}
