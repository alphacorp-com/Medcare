"use client";

import { useFormatter, useTranslations } from "next-intl";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

// Shapes returned by /api/v1/hr/staff-files/* (lib/hr/staff-file-service.ts).

export type Deadline = { source: "contract" | "credential"; id: string; kind: string; label: string; date: string; status: "expired" | "soon" };

export type Contract = { id: string; kind: string; position: string; startDate: string; endDate: string | null; reference: string | null; notes: string | null };
export type Credential = {
  id: string; kind: string; title: string; issuer: string | null; reference: string | null; issuedOn: string | null; expiresOn: string | null;
  verifiedAt: string | null; verifiedByName: string | null;
};
export type StaffDocument = {
  id: string; title: string; category: string; fileName: string; mimeType: string; sizeBytes: number; createdAt: string;
  uploadedByName: string | null; removedAt: string | null; removeReason: string | null; removedByName: string | null;
};
export type StaffFile = {
  staff: {
    id: string; fullName: string; cadre: string; inPost: boolean; hiredAt: string | null; leftAt: string | null; hasAccount: boolean;
    departmentName: string | null; matricule: string | null; phone: string | null; emergencyContactName: string | null;
    emergencyContactPhone: string | null; emergencyContactRelation: string | null;
    // Fingerprint of the identity photo, null without one (docs/adr/0023).
    photoVersion: string | null;
  };
  contracts: Contract[];
  credentials: Credential[];
  documents: StaffDocument[];
  deadlines: Deadline[];
  isOwn: boolean;
  rights: { editContact: boolean; setMatricule: boolean; manage: boolean; verify: boolean };
};
export type StaffFileRow = {
  id: string; fullName: string; cadre: string; inPost: boolean; matricule: string | null; departmentName: string | null;
  contract: { kind: string; position: string; endDate: string | null } | null;
  credentials: number; documents: number;
  missing: { contract: boolean; phone: boolean; emergencyContact: boolean };
  deadlines: Deadline[];
};

export const FILE_KEYS = { me: "staff-file-me", list: "staff-file-list", file: "staff-file" } as const;

const KNOWN_ERRORS = new Set([
  "forbidden", "own_file", "not_found", "already_verified", "already_removed", "document_removed", "invalid_phone", "invalid_contact",
  "invalid_matricule", "invalid_kind", "invalid_position", "invalid_dates", "invalid_reference", "invalid_notes", "invalid_title",
  "invalid_issuer", "invalid_category", "file_required", "file_too_large", "unsupported_type", "reason_required", "module_inactive",
  "card_unreadable", "card_unknown", "too_many_lookups",
]);

export function useFileError() {
  const t = useTranslations("staffFile.errors");
  return (error: unknown): string => {
    // A host may refuse a large upload before the application answers.
    if (error instanceof ApiError && error.status === 413) return t("file_too_large");
    const code = error instanceof Error ? error.message : "";
    return KNOWN_ERRORS.has(code) ? t(code) : t("generic");
  };
}

// "YYYY-MM-DD" → a date in the user's language, without any time-zone shift.
export function useDay() {
  const format = useFormatter();
  return (value: string | null): string => (value ? format.dateTime(new Date(`${value}T00:00:00.000Z`), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—");
}

export function DeadlineBadge({ deadline, withLabel = false }: { deadline: Deadline; withLabel?: boolean }) {
  const t = useTranslations("staffFile");
  const day = useDay();
  return (
    <span className={cn("inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold", deadline.status === "expired" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800")}>
      {withLabel && <span className="mr-1 font-normal">{deadline.label} ·</span>}
      {t(deadline.status === "expired" ? "expired_on" : "expires_on", { date: day(deadline.date) })}
    </span>
  );
}
