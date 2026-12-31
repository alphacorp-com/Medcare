"use client";

import { useFormatter, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

// Shapes returned by /api/v1/hr/working-time/* (lib/hr/working-time-service.ts). Durations
// are minutes.

export type Totals = { worked: number; night: number; weekend: number; holiday: number; overtime: number; onCallDays: number; absences: number; plannedShifts: number };
export type Week = Totals & { weekStart: string };
export type AdjustmentKind = "recovery" | "payment" | "correction";
export type Adjustment = { id: string; kind: AdjustmentKind; minutes: number; date: string; note: string | null; createdByName: string | null; cancelled: boolean; cancelledByName: string | null };
export type Person = {
  userId: string; fullName: string; matricule: string | null; cadre: string | null; staffMemberId: string | null; weeklyMinutes: number;
  ownWeeklyMinutes: boolean; totals: Totals; leaveDays: number; recoveryMinutes: number; paymentMinutes: number; balance: number;
};
export type Counter = Person & { weeks: Week[]; adjustments: Adjustment[] };
export type Period = { from: string; to: string };
export type Rights = { seeTeam: boolean; adjust: boolean; manageSettings: boolean };
export type Settings = {
  rules: { weeklyHours: number; nightStart: string; nightEnd: string; weekendDays: "sunday" | "saturday_sunday"; counterStartDate: string } | null;
  holidays: { id: string; date: string; name: string }[];
  canManage: boolean;
};

export const TIME_KEYS = { me: "working-time-me", team: "working-time-team", user: "working-time-user", settings: "working-time-settings" } as const;

const KNOWN_ERRORS = new Set([
  "forbidden", "own_counter", "not_found", "not_configured", "insufficient_balance", "already_cancelled", "no_staff_record", "holiday_exists",
  "invalid_month", "invalid_weekly_hours", "invalid_night_window", "invalid_weekend_days", "invalid_counter_start", "invalid_date", "invalid_name",
  "invalid_kind", "invalid_hours", "invalid_note", "note_required", "module_inactive",
]);

export function useTimeError() {
  const t = useTranslations("workingTime.errors");
  return (error: unknown): string => {
    const code = error instanceof Error ? error.message : "";
    return KNOWN_ERRORS.has(code) ? t(code) : t("generic");
  };
}

// Minutes as "48 h 30"; a negative counter keeps its sign.
export const formatHours = (minutes: number): string => {
  const absolute = Math.abs(minutes);
  const rest = absolute % 60;
  return `${minutes < 0 ? "−" : ""}${Math.floor(absolute / 60)} h${rest ? ` ${String(rest).padStart(2, "0")}` : ""}`;
};

// "YYYY-MM-DD" → a date in the user's language, without any time-zone shift.
export function useDay() {
  const format = useFormatter();
  return (value: string, withYear = true): string => format.dateTime(new Date(`${value}T00:00:00.000Z`), { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
}

export const currentMonth = (): string => new Date().toISOString().slice(0, 7);
const shiftMonth = (month: string, delta: number): string => {
  const date = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
};

export function MonthPicker({ month, onChange, period }: { month: string; onChange: (month: string) => void; period: Period | null }) {
  const t = useTranslations("workingTime");
  const format = useFormatter();
  const day = useDay();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" className="h-8 w-8 p-0" aria-label={t("previous_month")} onClick={() => onChange(shiftMonth(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
      <div className="min-w-32 text-center text-sm font-semibold capitalize text-slate-800">{format.dateTime(new Date(`${month}-01T00:00:00.000Z`), { month: "long", year: "numeric", timeZone: "UTC" })}</div>
      <Button size="sm" variant="outline" className="h-8 w-8 p-0" aria-label={t("next_month")} disabled={month >= currentMonth()} onClick={() => onChange(shiftMonth(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
      {period && <span className="text-[11px] text-slate-500">{t("period_weeks", { from: day(period.from), to: day(period.to) })}</span>}
    </div>
  );
}
