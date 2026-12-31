"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Download, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { CounterView } from "./CounterView";
import { formatHours, MonthPicker, TIME_KEYS, useTimeError, type Counter, type Period, type Person } from "./shared";

// Everyone on the planning, for one month (MODULE_HR read), and the file for the payroll.
export function TeamTab({ month, onMonth }: { month: string; onMonth: (month: string) => void }) {
  const t = useTranslations("workingTime");
  const locale = useLocale();
  const timeError = useTimeError();
  const [openId, setOpenId] = useState<string | null>(null);
  const team = useQuery({ queryKey: [TIME_KEYS.team, month], queryFn: () => apiFetch<{ data: { period: Period; people: Person[] } }>(`/api/v1/hr/working-time/team?month=${month}`) });
  const people = team.data?.data.people ?? [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <MonthPicker month={month} onChange={onMonth} period={team.data?.data.period ?? null} />
        <a href={`/api/v1/hr/working-time/export?month=${month}&lang=${locale === "en" ? "en" : "fr"}`} className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50">
          <Download className="mr-1 h-3.5 w-3.5" /> {t("export_pay")}
        </a>
      </div>
      <div className="overflow-x-auto rounded border border-slate-200 bg-white shadow-sm">
        {team.isLoading ? (
          <div className="flex h-32 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : team.isError ? (
          <p className="p-4 text-xs text-red-600">{timeError(team.error)}</p>
        ) : people.length === 0 ? (
          <p className="p-6 text-center text-xs italic text-slate-400">{t("no_people")}</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                {["person", "worked", "night", "weekend", "overtime", "on_call_days", "absences", "counter"].map((column) => <th key={column} className="px-3 py-2">{t(column)}</th>)}
              </tr>
            </thead>
            <tbody>
              {people.map((person) => (
                <tr key={person.userId} className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-slate-50" onClick={() => setOpenId(person.userId)}>
                  <td className="px-3 py-2">
                    <button type="button" className="text-left font-medium text-slate-800 hover:underline">{person.fullName}</button>
                    <div className="text-[10px] text-slate-500">{[person.matricule, formatHours(person.weeklyMinutes) + t("per_week")].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td className="px-3 py-2 font-medium text-slate-900">{formatHours(person.totals.worked)}</td>
                  <td className="px-3 py-2">{formatHours(person.totals.night)}</td>
                  <td className="px-3 py-2">{formatHours(person.totals.weekend)}</td>
                  <td className={cn("px-3 py-2", person.totals.overtime > 0 && "font-semibold text-amber-700")}>{formatHours(person.totals.overtime)}</td>
                  <td className="px-3 py-2">{person.totals.onCallDays}</td>
                  <td className={cn("px-3 py-2", person.totals.absences > 0 && "font-semibold text-red-700")}>{person.totals.absences}</td>
                  <td className={cn("px-3 py-2 font-semibold", person.balance < 0 ? "text-red-700" : "text-slate-900")}>{formatHours(person.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="text-[11px] text-slate-500">{t("team_legend")}</p>
      {openId && <PersonDialog userId={openId} month={month} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function PersonDialog({ userId, month, onClose }: { userId: string; month: string; onClose: () => void }) {
  const timeError = useTimeError();
  const detail = useQuery({ queryKey: [TIME_KEYS.user, userId, month], queryFn: () => apiFetch<{ data: { counter: Counter; canAdjust: boolean } }>(`/api/v1/hr/working-time/users/${userId}?month=${month}`) });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto bg-slate-50 sm:max-w-2xl">
        <DialogHeader><DialogTitle>{detail.data?.data.counter.fullName ?? "…"}</DialogTitle></DialogHeader>
        {detail.isLoading ? (
          <div className="flex h-24 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : detail.data ? (
          <CounterView counter={detail.data.data.counter} canAdjust={detail.data.data.canAdjust} />
        ) : (
          <p className="text-xs text-red-600">{timeError(detail.error)}</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
