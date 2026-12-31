"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { LEAVE_KEYS, useLeaveError, useTypeLabel, type LeaveRequest } from "./shared";

const iso = (year: number, month: number, day: number) => `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

// Who is away, day by day, over one month: granted leaves in green, pending ones in amber.
// One line per person, only for people who have a leave in the month.
export function CalendarTab() {
  const t = useTranslations("leave");
  const format = useFormatter();
  const leaveError = useLeaveError();
  const typeLabel = useTypeLabel();
  const now = new Date();
  const [{ year, month }, setMonth] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const from = iso(year, month, 1);
  const to = iso(year, month, lastDay);

  const requests = useQuery({
    queryKey: [LEAVE_KEYS.requests, "calendar", from],
    queryFn: () => apiFetch<{ data: LeaveRequest[] }>(`/api/v1/hr/leave/requests?from=${from}&to=${to}`),
  });
  const shown = (requests.data?.data ?? []).filter((request) => request.status === "approved" || request.status === "pending");
  const byStaff = new Map<string, { id: string; name: string; requests: LeaveRequest[] }>();
  for (const request of shown) {
    const entry = byStaff.get(request.staff.id) ?? { id: request.staff.id, name: request.staff.fullName, requests: [] };
    entry.requests.push(request);
    byStaff.set(request.staff.id, entry);
  }
  const people = [...byStaff.values()].sort((a, b) => a.name.localeCompare(b.name));
  const days = Array.from({ length: lastDay }, (_, index) => index + 1);
  const shift = (delta: number) => setMonth(({ year: y, month: m }) => ({ year: y + Math.floor((m + delta) / 12), month: (((m + delta) % 12) + 12) % 12 }));
  const isSunday = (day: number) => new Date(Date.UTC(year, month, day)).getUTCDay() === 0;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" className="h-8 w-8 p-0" aria-label={t("previous_month")} onClick={() => shift(-1)}><ChevronLeft className="h-4 w-4" /></Button>
        <div className="min-w-36 text-center text-sm font-semibold capitalize text-slate-800">{format.dateTime(new Date(Date.UTC(year, month, 1)), { month: "long", year: "numeric", timeZone: "UTC" })}</div>
        <Button size="sm" variant="outline" className="h-8 w-8 p-0" aria-label={t("next_month")} onClick={() => shift(1)}><ChevronRight className="h-4 w-4" /></Button>
        <div className="ml-auto flex items-center gap-3 text-[11px] text-slate-600">
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-green-500" /> {t("status_approved")}</span>
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-amber-300" /> {t("status_pending")}</span>
        </div>
      </div>

      <div className="overflow-x-auto rounded border border-slate-200 bg-white shadow-sm">
        {requests.isLoading ? (
          <div className="flex h-32 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : requests.isError ? (
          <p className="p-4 text-xs text-red-600">{leaveError(requests.error)}</p>
        ) : people.length === 0 ? (
          <p className="p-6 text-center text-xs italic text-slate-400">{t("calendar_empty")}</p>
        ) : (
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr className="bg-slate-50 text-slate-500">
                <th className="sticky left-0 z-10 bg-slate-50 px-3 py-1.5 text-left font-bold uppercase">{t("staff_member")}</th>
                {days.map((day) => <th key={day} className={cn("w-6 min-w-6 py-1.5 text-center font-semibold", isSunday(day) && "text-slate-300")}>{day}</th>)}
              </tr>
            </thead>
            <tbody>
              {people.map((person) => (
                <tr key={person.id} className="border-t border-slate-100">
                  <td className="sticky left-0 z-10 whitespace-nowrap bg-white px-3 py-1.5 text-xs font-medium text-slate-800">{person.name}</td>
                  {days.map((day) => {
                    const date = iso(year, month, day);
                    const request = person.requests.find((candidate) => candidate.startDate <= date && date <= candidate.endDate);
                    return (
                      <td key={day} className="p-0.5">
                        <div title={request ? `${typeLabel(request)} — ${t(`status_${request.status}`)}` : undefined} className={cn("h-5 rounded-sm", request ? (request.status === "approved" ? "bg-green-500" : "bg-amber-300") : isSunday(day) ? "bg-slate-50" : "")} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
