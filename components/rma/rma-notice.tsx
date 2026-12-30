"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { Link } from "@/i18n/routing";
import { apiFetch } from "@/lib/api-client";
import { assignmentFor, rmaBlock, type FacilityCategory, type RmaBlock, type RmaType } from "@/lib/rma/facility";
import { useAppStore } from "@/lib/store/useAppStore";

export interface RmaAssignmentDto {
  id: string;
  category: FacilityCategory;
  rmaType: RmaType;
  effectiveFrom: string;
  createdAt: string;
}

export const RMA_QUERY_KEY = ["settings", "rma"];

export function useRmaAssignments() {
  return useQuery({
    queryKey: RMA_QUERY_KEY,
    queryFn: async () => (await apiFetch<{ data: RmaAssignmentDto[] }>("/api/v1/settings/rma")).data.map((a) => ({ ...a, createdAt: new Date(a.createdAt) })),
  });
}

// Warns that the RMA3 on screen is not (or not known to be) the form this facility files. The
// server enforces it for DHIS2 (assertRma3Reportable); this only informs.
export function RmaBlockNotice({ block }: { block: RmaBlock }) {
  const t = useTranslations("settings.rma");
  const isAdmin = useAppStore((state) => state.currentUser?.isSystemAdmin === true);
  return (
    <div role="alert" className="flex items-start gap-2 rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <p>
        {t(`block.${block}`)}{" "}
        {isAdmin && <Link href="/settings/rma" className="font-semibold underline">{t("configure")}</Link>}
      </p>
    </div>
  );
}

export function RmaNotice({ period }: { period: string }) {
  const { data } = useRmaAssignments();
  const block = data ? rmaBlock(assignmentFor(data, period)) : null;
  return block ? <RmaBlockNotice block={block} /> : null;
}
