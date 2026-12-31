"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, jsonInit, selectClass, today } from "@/components/programs/form-bits";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { formatHours, TIME_KEYS, useDay, useTimeError, type AdjustmentKind, type Counter } from "./shared";

function useRefresh() {
  const queryClient = useQueryClient();
  return () => { for (const key of [TIME_KEYS.me, TIME_KEYS.team, TIME_KEYS.user]) queryClient.invalidateQueries({ queryKey: [key] }); };
}

function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "warn" | "bad" }) {
  return (
    <div className="rounded border border-slate-200 bg-white p-2.5 shadow-sm">
      <div className="text-[10px] uppercase text-slate-500">{label}</div>
      <div className={cn("text-base font-semibold", tone === "bad" ? "text-red-700" : tone === "warn" ? "text-amber-700" : "text-slate-900")}>{value}</div>
      {hint && <div className="text-[10px] text-slate-500">{hint}</div>}
    </div>
  );
}

// One person's month and hours counter (docs/adr/0022). `canAdjust` is computed by the server
// for this viewer and this person; every route checks it again.
export function CounterView({ counter, canAdjust }: { counter: Counter; canAdjust: boolean }) {
  const t = useTranslations("workingTime");
  const day = useDay();
  const timeError = useTimeError();
  const refresh = useRefresh();
  const [dialog, setDialog] = useState<"adjust" | "weekly" | null>(null);
  const { totals } = counter;

  const cancel = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/hr/working-time/adjustments/${id}`, jsonInit("PATCH", {})),
    onSuccess: () => { toast.success(t("adjustment_cancelled")); refresh(); },
    onError: (error) => toast.error(timeError(error)),
  });

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label={t("worked")} value={formatHours(totals.worked)} hint={t("weekly_base", { hours: formatHours(counter.weeklyMinutes) })} />
        <Tile label={t("overtime")} value={formatHours(totals.overtime)} tone={totals.overtime > 0 ? "warn" : undefined} />
        <Tile label={t("night")} value={formatHours(totals.night)} />
        <Tile label={t("weekend")} value={formatHours(totals.weekend)} hint={totals.holiday > 0 ? t("holiday_hint", { hours: formatHours(totals.holiday) }) : undefined} />
        <Tile label={t("on_call_days")} value={String(totals.onCallDays)} />
        <Tile label={t("absences")} value={String(totals.absences)} tone={totals.absences > 0 ? "bad" : undefined} />
        <Tile label={t("leave_days")} value={String(counter.leaveDays)} />
        <Tile label={t("counter")} value={formatHours(counter.balance)} hint={t("counter_hint")} tone={counter.balance < 0 ? "bad" : undefined} />
      </div>
      {totals.plannedShifts > 0 && <p className="text-[11px] text-slate-500">{t("planned_hint", { count: totals.plannedShifts })}</p>}

      <div className="overflow-x-auto rounded border border-slate-200 bg-white shadow-sm">
        {counter.weeks.length === 0 ? (
          <p className="p-4 text-center text-xs italic text-slate-400">{t("no_shift")}</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                <th className="px-3 py-2">{t("week")}</th><th className="px-3 py-2">{t("worked")}</th><th className="px-3 py-2">{t("night")}</th>
                <th className="px-3 py-2">{t("weekend")}</th><th className="px-3 py-2">{t("holiday")}</th><th className="px-3 py-2">{t("overtime")}</th>
              </tr>
            </thead>
            <tbody>
              {counter.weeks.map((week) => (
                <tr key={week.weekStart} className="border-b border-slate-100 last:border-0">
                  <td className="px-3 py-1.5 text-slate-700">{t("week_of", { date: day(week.weekStart, false) })}</td>
                  <td className="px-3 py-1.5 font-medium text-slate-900">{formatHours(week.worked)}</td>
                  <td className="px-3 py-1.5">{formatHours(week.night)}</td>
                  <td className="px-3 py-1.5">{formatHours(week.weekend)}</td>
                  <td className="px-3 py-1.5">{formatHours(week.holiday)}</td>
                  <td className={cn("px-3 py-1.5", week.overtime > 0 && "font-semibold text-amber-700")}>{formatHours(week.overtime)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="rounded border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
          <h3 className="text-xs font-bold uppercase text-slate-600">{t("movements")}</h3>
          {canAdjust && (
            <div className="flex gap-2">
              <Button size="sm" variant="outline" className="h-7 text-xs" disabled={!counter.staffMemberId} title={counter.staffMemberId ? undefined : t("no_staff_record_hint")} onClick={() => setDialog("weekly")}>{t("set_weekly")}</Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setDialog("adjust")}><Plus className="mr-1 h-3 w-3" /> {t("add_movement")}</Button>
            </div>
          )}
        </div>
        {counter.adjustments.length === 0 ? (
          <p className="p-3 text-xs italic text-slate-400">{t("no_movement")}</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-xs">
            {counter.adjustments.map((adjustment) => (
              <li key={adjustment.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
                <div className={adjustment.cancelled ? "text-slate-400 line-through" : "text-slate-700"}>
                  <span className="font-semibold">{t(`kind_${adjustment.kind}`)}</span> · {day(adjustment.date)} · {formatHours(adjustment.kind === "correction" ? adjustment.minutes : -adjustment.minutes)}
                  {adjustment.note && <span className="text-slate-500"> — {adjustment.note}</span>}
                  {adjustment.createdByName && <span className="text-slate-400"> ({adjustment.createdByName})</span>}
                </div>
                {adjustment.cancelled ? (
                  <span className="text-[10px] text-slate-400">{t("cancelled_by", { name: adjustment.cancelledByName ?? "—" })}</span>
                ) : canAdjust ? (
                  <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" disabled={cancel.isPending} onClick={() => cancel.mutate(adjustment.id)}>{t("cancel_movement")}</Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      {dialog === "adjust" && <AdjustDialog counter={counter} onClose={() => setDialog(null)} />}
      {dialog === "weekly" && <WeeklyDialog counter={counter} onClose={() => setDialog(null)} />}
    </div>
  );
}

function AdjustDialog({ counter, onClose }: { counter: Counter; onClose: () => void }) {
  const t = useTranslations("workingTime");
  const timeError = useTimeError();
  const refresh = useRefresh();
  const [form, setForm] = useState({ kind: "recovery" as AdjustmentKind, hours: "", date: today(), note: "" });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const hours = Number(form.hours);
  const validHours = form.hours !== "" && Number.isFinite(hours) && hours !== 0 && Number.isInteger(hours * 2) && (form.kind === "correction" || hours > 0);
  const valid = validHours && form.date !== "" && (form.kind !== "correction" || form.note.trim().length >= 3);

  const save = useMutation({
    mutationFn: () => apiFetch(`/api/v1/hr/working-time/users/${counter.userId}/adjustments`, jsonInit("POST", { kind: form.kind, hours, date: form.date, note: form.note })),
    onSuccess: () => { toast.success(t("movement_saved")); refresh(); onClose(); },
    onError: (error) => toast.error(timeError(error)),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader><DialogTitle>{t("add_movement")} — {counter.fullName}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("movement_kind")} className="col-span-2">
            <select value={form.kind} onChange={(e) => set({ kind: e.target.value as AdjustmentKind })} className={selectClass}>
              {(["recovery", "payment", "correction"] as const).map((kind) => <option key={kind} value={kind}>{t(`kind_${kind}`)}</option>)}
            </select>
          </Field>
          <Field label={t("hours")}><Input type="number" step={0.5} value={form.hours} onChange={(e) => set({ hours: e.target.value })} className="h-8 text-xs" /></Field>
          <Field label={t("date")}><Input type="date" value={form.date} max={today()} onChange={(e) => set({ date: e.target.value })} className="h-8 text-xs" /></Field>
          <Field label={form.kind === "correction" ? t("note_required") : t("note")} className="col-span-2"><Input value={form.note} maxLength={300} onChange={(e) => set({ note: e.target.value })} className="h-8 text-xs" /></Field>
          <p className="col-span-2 text-[11px] text-slate-500">{t(`kind_${form.kind}_hint`)} {t("counter_now", { hours: formatHours(counter.balance) })}</p>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>{t("close")}</Button>
          <Button size="sm" disabled={!valid || save.isPending} onClick={() => save.mutate()}>{t("save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function WeeklyDialog({ counter, onClose }: { counter: Counter; onClose: () => void }) {
  const t = useTranslations("workingTime");
  const timeError = useTimeError();
  const refresh = useRefresh();
  const [hours, setHours] = useState(counter.ownWeeklyMinutes ? String(counter.weeklyMinutes / 60) : "");
  const value = Number(hours);
  const valid = hours === "" || (Number.isFinite(value) && value >= 1 && value <= 84 && Number.isInteger(value * 2));

  const save = useMutation({
    mutationFn: () => apiFetch(`/api/v1/hr/working-time/users/${counter.userId}/weekly-hours`, jsonInit("PUT", { weeklyHours: hours === "" ? null : value })),
    onSuccess: () => { toast.success(t("weekly_saved")); refresh(); onClose(); },
    onError: (error) => toast.error(timeError(error)),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader><DialogTitle>{t("set_weekly")} — {counter.fullName}</DialogTitle></DialogHeader>
        <Field label={t("weekly_hours_person")}><Input type="number" step={0.5} min={1} max={84} value={hours} placeholder={t("facility_default")} onChange={(e) => setHours(e.target.value)} className="h-8 text-xs" /></Field>
        <p className="text-[11px] text-slate-500">{t("weekly_person_hint")}</p>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>{t("close")}</Button>
          <Button size="sm" disabled={!valid || save.isPending} onClick={() => save.mutate()}>{t("save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
