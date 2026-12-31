"use client";

import { useFormatter, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

// Shapes returned by /api/v1/hr/leave/* (lib/hr/leave-service.ts). What a viewer may not see
// arrives as null: the server removed it.

export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled";

export type LeaveRequest = {
  id: string;
  staff: { id: string; fullName: string; cadre: string; departmentName: string | null };
  // Null: a confidential type, hidden from this viewer.
  type: { id: string; name: string; requiresDocument: boolean } | null;
  startDate: string;
  endDate: string;
  days: number;
  status: LeaveStatus;
  reason: string | null;
  isOwn: boolean;
  requestedByName: string | null;
  headOpinion: "favourable" | "unfavourable" | null;
  headOpinionNote: string | null;
  headOpinionByName: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  documentReceived: boolean | null;
  createdAt: string;
  allowed: { opinion: boolean; approve: boolean; reject: boolean; cancel: boolean };
};

export type LeaveDetail = LeaveRequest & { cover: { colleagues: number; onLeave: number; present: number } | null };

export type LeaveType = {
  id: string;
  name: string;
  annualDays: number | null;
  dayCount: "calendar" | "working_days";
  carryOverMaxDays: number;
  requiresDocument: boolean;
  confidential: boolean;
  isActive: boolean;
};

export type BalanceSummary = { entitled: number | null; carried: number; approved: number; pending: number; remaining: number | null };
export type StaffBalance = { typeId: string; typeName: string; summary: BalanceSummary };

export type LeaveRights = { seeTeam: boolean; seeBalances: boolean; fileForOthers: boolean; setBalances: boolean; manageTypes: boolean };

export type MyLeave = {
  year: number;
  staff: { id: string; fullName: string; cadre: string; departmentId: string | null } | null;
  balances: StaffBalance[];
  requests: LeaveRequest[];
  rights: LeaveRights;
};

const KNOWN_ERRORS = new Set([
  "forbidden", "own_request", "own_balance", "not_pending", "not_cancellable", "not_found", "no_staff_record", "invalid_staff", "invalid_type",
  "invalid_dates", "period_too_long", "period_out_of_range", "invalid_reason", "no_days", "overlap", "insufficient_balance", "note_required",
  "invalid_note", "invalid_name", "name_taken", "invalid_annual_days", "invalid_carry_over", "invalid_days", "invalid_year", "module_inactive",
]);

// The API answers with a code; unknown codes fall back to a generic message.
export function useLeaveError() {
  const t = useTranslations("leave.errors");
  return (error: unknown): string => {
    const code = error instanceof Error ? error.message : "";
    return KNOWN_ERRORS.has(code) ? t(code) : t("generic");
  };
}

const STATUS_STYLES: Record<LeaveStatus, string> = {
  pending: "bg-amber-100 text-amber-800",
  approved: "bg-green-100 text-green-700",
  rejected: "bg-red-100 text-red-700",
  cancelled: "bg-slate-100 text-slate-600",
};

export function StatusBadge({ status }: { status: LeaveStatus }) {
  const t = useTranslations("leave");
  return <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", STATUS_STYLES[status])}>{t(`status_${status}`)}</span>;
}

// Dates are calendar days: always shown in UTC so that no time zone moves them.
export function usePeriod() {
  const format = useFormatter();
  const t = useTranslations("leave");
  const day = (iso: string) => format.dateTime(new Date(`${iso}T00:00:00.000Z`), { dateStyle: "medium", timeZone: "UTC" });
  return (request: Pick<LeaveRequest, "startDate" | "endDate" | "days">) =>
    `${request.startDate === request.endDate ? day(request.startDate) : `${day(request.startDate)} → ${day(request.endDate)}`} · ${t("days_count", { count: request.days })}`;
}

// A confidential type the viewer may not see is shown as a plain absence.
export function useTypeLabel() {
  const t = useTranslations("leave");
  return (request: Pick<LeaveRequest, "type">) => request.type?.name ?? t("absence");
}

export const LEAVE_KEYS = { me: "leave-me", requests: "leave-requests", balances: "leave-balances", types: "leave-types", detail: "leave-detail" } as const;
