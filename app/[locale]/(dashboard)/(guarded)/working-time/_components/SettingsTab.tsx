"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, jsonInit, selectClass } from "@/components/programs/form-bits";
import { apiFetch } from "@/lib/api-client";
import { TIME_KEYS, useDay, useTimeError, type Settings } from "./shared";

// The facility's counting rules and public holidays: administrators only (the API checks it).
// No value is proposed: weekly time and the night window depend on the employer and on the
// status of the staff, and are for the facility to set.
export function SettingsTab({ settings }: { settings: Settings }) {
  const t = useTranslations("workingTime");
  const day = useDay();
  const timeError = useTimeError();
  const queryClient = useQueryClient();
  const refresh = () => { for (const key of Object.values(TIME_KEYS)) queryClient.invalidateQueries({ queryKey: [key] }); };
  const rules = settings.rules;
  const [form, setForm] = useState({
    weeklyHours: rules ? String(rules.weeklyHours) : "", nightStart: rules?.nightStart ?? "", nightEnd: rules?.nightEnd ?? "",
    weekendDays: rules?.weekendDays ?? "sunday", counterStartDate: rules?.counterStartDate ?? "",
  });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const [holiday, setHoliday] = useState({ date: "", name: "" });
  const weekly = Number(form.weeklyHours);
  const valid = form.weeklyHours !== "" && weekly >= 1 && weekly <= 84 && Number.isInteger(weekly * 2) && form.nightStart !== "" && form.nightEnd !== "" && form.nightStart !== form.nightEnd && form.counterStartDate !== "";

  const saveRules = useMutation({
    mutationFn: () => apiFetch("/api/v1/hr/working-time/settings", jsonInit("PUT", { ...form, weeklyHours: weekly })),
    onSuccess: () => { toast.success(t("rules_saved")); refresh(); },
    onError: (error) => toast.error(timeError(error)),
  });
  const addHoliday = useMutation({
    mutationFn: () => apiFetch("/api/v1/hr/working-time/holidays", jsonInit("POST", holiday)),
    onSuccess: () => { setHoliday({ date: "", name: "" }); refresh(); },
    onError: (error) => toast.error(timeError(error)),
  });
  const removeHoliday = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/hr/working-time/holidays/${id}`, { method: "DELETE" }),
    onSuccess: refresh,
    onError: (error) => toast.error(timeError(error)),
  });

  return (
    <div className="grid max-w-4xl grid-cols-1 gap-4 lg:grid-cols-2">
      <section className="space-y-3 rounded border border-slate-200 bg-white p-3 shadow-sm">
        <h2 className="text-xs font-bold uppercase text-slate-600">{t("rules_title")}</h2>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("weekly_hours")} className="col-span-2"><Input type="number" step={0.5} min={1} max={84} value={form.weeklyHours} onChange={(e) => set({ weeklyHours: e.target.value })} className="h-8 text-xs" /></Field>
          <Field label={t("night_start")}><Input type="time" value={form.nightStart} onChange={(e) => set({ nightStart: e.target.value })} className="h-8 text-xs" /></Field>
          <Field label={t("night_end")}><Input type="time" value={form.nightEnd} onChange={(e) => set({ nightEnd: e.target.value })} className="h-8 text-xs" /></Field>
          <Field label={t("weekend_days")} className="col-span-2">
            <select value={form.weekendDays} onChange={(e) => set({ weekendDays: e.target.value as typeof form.weekendDays })} className={selectClass}>
              <option value="sunday">{t("weekend_sunday")}</option>
              <option value="saturday_sunday">{t("weekend_saturday_sunday")}</option>
            </select>
          </Field>
          <Field label={t("counter_start")} className="col-span-2"><Input type="date" value={form.counterStartDate} onChange={(e) => set({ counterStartDate: e.target.value })} className="h-8 text-xs" /></Field>
        </div>
        <p className="text-[11px] text-slate-500">{t("rules_hint")}</p>
        {rules && <p className="text-[11px] text-amber-700">{t("rules_change_warning")}</p>}
        <div className="flex justify-end"><Button size="sm" disabled={!valid || saveRules.isPending} onClick={() => saveRules.mutate()}>{t("save")}</Button></div>
      </section>

      <section className="space-y-3 rounded border border-slate-200 bg-white p-3 shadow-sm">
        <h2 className="text-xs font-bold uppercase text-slate-600">{t("holidays_title")}</h2>
        <div className="flex flex-wrap items-end gap-2">
          <Field label={t("date")}><Input type="date" value={holiday.date} onChange={(e) => setHoliday((h) => ({ ...h, date: e.target.value }))} className="h-8 text-xs" /></Field>
          <Field label={t("holiday_name")} className="min-w-32 flex-1"><Input value={holiday.name} maxLength={80} onChange={(e) => setHoliday((h) => ({ ...h, name: e.target.value }))} className="h-8 text-xs" /></Field>
          <Button size="sm" variant="outline" className="h-8 text-xs" disabled={!holiday.date || holiday.name.trim().length < 2 || addHoliday.isPending} onClick={() => addHoliday.mutate()}>{t("add")}</Button>
        </div>
        {settings.holidays.length === 0 ? (
          <p className="text-xs italic text-slate-400">{t("no_holiday")}</p>
        ) : (
          <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto text-xs">
            {settings.holidays.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-2 py-1.5">
                <span><span className="font-medium text-slate-800">{day(item.date)}</span> <span className="text-slate-600">· {item.name}</span></span>
                <button type="button" className="text-slate-400 hover:text-red-600 disabled:opacity-40" aria-label={t("remove_holiday")} disabled={removeHoliday.isPending} onClick={() => removeHoliday.mutate(item.id)}><Trash2 className="h-3.5 w-3.5" /></button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-[11px] text-slate-500">{t("holidays_hint")}</p>
      </section>
    </div>
  );
}
