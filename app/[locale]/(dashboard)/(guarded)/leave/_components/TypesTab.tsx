"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Check, Field, jsonInit, selectClass } from "@/components/programs/form-bits";
import { apiFetch } from "@/lib/api-client";
import { LEAVE_KEYS, useLeaveError, type LeaveType } from "./shared";

type Form = { name: string; annualDays: string; dayCount: "calendar" | "working_days"; carryOverMaxDays: string; requiresDocument: boolean; confidential: boolean; isActive: boolean };
const EMPTY: Form = { name: "", annualDays: "", dayCount: "calendar", carryOverMaxDays: "0", requiresDocument: false, confidential: false, isActive: true };

// Usual kinds of leave, to start from. No number of days is proposed: entitlements depend on
// the employer and the person's status, and are for the facility to set.
const PRESETS: { key: string; form: Partial<Form> }[] = [
  { key: "annual", form: {} },
  { key: "sick", form: { requiresDocument: true, confidential: true } },
  { key: "maternity", form: { requiresDocument: true, confidential: true } },
  { key: "exceptional", form: {} },
  { key: "unpaid", form: {} },
  { key: "training", form: {} },
];

// Leave types of the facility: administrators only (the API checks it). A type is never
// deleted, it is deactivated.
export function TypesTab() {
  const t = useTranslations("leave");
  const leaveError = useLeaveError();
  const [editing, setEditing] = useState<LeaveType | "new" | null>(null);
  const types = useQuery({ queryKey: [LEAVE_KEYS.types], queryFn: () => apiFetch<{ data: LeaveType[] }>("/api/v1/hr/leave/types") });
  const rows = types.data?.data ?? [];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-500">{t("types_intro")}</p>
        <Button size="sm" className="h-8 shrink-0 text-xs" onClick={() => setEditing("new")}><Plus className="mr-1 h-3.5 w-3.5" /> {t("new_type")}</Button>
      </div>
      <div className="rounded border border-slate-200 bg-white shadow-sm">
        {types.isLoading ? (
          <div className="flex h-32 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : types.isError ? (
          <p className="p-4 text-xs text-red-600">{leaveError(types.error)}</p>
        ) : rows.length === 0 ? (
          <p className="p-6 text-center text-xs italic text-slate-400">{t("no_types")}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((type) => (
              <li key={type.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div>
                  <div className={`text-xs font-semibold ${type.isActive ? "text-slate-800" : "text-slate-400 line-through"}`}>{type.name}</div>
                  <div className="text-[11px] text-slate-600">
                    {[
                      type.annualDays === null ? t("no_quota_label") : t("days_per_year", { count: type.annualDays }),
                      type.dayCount === "working_days" ? t("count_working_days_short") : t("count_calendar_short"),
                      type.carryOverMaxDays > 0 ? t("carry_max", { count: type.carryOverMaxDays }) : null,
                      type.requiresDocument ? t("requires_document") : null,
                      type.confidential ? t("confidential") : null,
                    ].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setEditing(type)}><Pencil className="mr-1 h-3 w-3" /> {t("edit")}</Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {editing && <TypeDialog type={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function TypeDialog({ type, onClose }: { type: LeaveType | null; onClose: () => void }) {
  const t = useTranslations("leave");
  const leaveError = useLeaveError();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Form>(
    type ? { name: type.name, annualDays: type.annualDays === null ? "" : String(type.annualDays), dayCount: type.dayCount, carryOverMaxDays: String(type.carryOverMaxDays), requiresDocument: type.requiresDocument, confidential: type.confidential, isActive: type.isActive } : EMPTY
  );
  const set = (patch: Partial<Form>) => setForm((current) => ({ ...current, ...patch }));
  const days = (value: string) => /^\d{1,3}$/.test(value) && Number(value) <= 366;
  const valid = Boolean(form.name.trim()) && (form.annualDays === "" || days(form.annualDays)) && days(form.carryOverMaxDays);

  const save = useMutation({
    mutationFn: () => {
      const body = { ...form, name: form.name.trim(), annualDays: form.annualDays === "" ? null : Number(form.annualDays), carryOverMaxDays: Number(form.carryOverMaxDays) };
      return apiFetch(type ? `/api/v1/hr/leave/types/${type.id}` : "/api/v1/hr/leave/types", jsonInit(type ? "PATCH" : "POST", body));
    },
    onSuccess: () => {
      toast.success(t("type_saved"));
      for (const key of [LEAVE_KEYS.types, LEAVE_KEYS.balances, LEAVE_KEYS.me]) queryClient.invalidateQueries({ queryKey: [key] });
      onClose();
    },
    onError: (error) => toast.error(leaveError(error)),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader><DialogTitle>{type ? t("edit_type") : t("new_type")}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {!type && (
            <div className="flex flex-wrap gap-1.5 sm:col-span-2">
              {PRESETS.map((preset) => (
                <button key={preset.key} type="button" onClick={() => setForm({ ...EMPTY, ...preset.form, name: t(`preset_${preset.key}`) })} className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-50">
                  {t(`preset_${preset.key}`)}
                </button>
              ))}
            </div>
          )}
          <Field label={t("type_name")} className="sm:col-span-2"><Input value={form.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} className="h-8 text-xs" /></Field>
          <Field label={t("annual_days")}><Input type="number" min={0} max={366} value={form.annualDays} placeholder={t("no_quota_label")} onChange={(e) => set({ annualDays: e.target.value })} className="h-8 text-xs" /></Field>
          <Field label={t("carry_over_max")}><Input type="number" min={0} max={366} value={form.carryOverMaxDays} onChange={(e) => set({ carryOverMaxDays: e.target.value })} className="h-8 text-xs" /></Field>
          <Field label={t("day_count")} className="sm:col-span-2">
            <select value={form.dayCount} onChange={(e) => set({ dayCount: e.target.value as Form["dayCount"] })} className={selectClass}>
              <option value="calendar">{t("count_calendar")}</option>
              <option value="working_days">{t("count_working_days")}</option>
            </select>
          </Field>
          <div className="space-y-1.5 sm:col-span-2">
            <Check label={t("requires_document_long")} checked={form.requiresDocument} onChange={(value) => set({ requiresDocument: value })} />
            <Check label={t("confidential_long")} checked={form.confidential} onChange={(value) => set({ confidential: value })} />
            {type && <Check label={t("active")} checked={form.isActive} onChange={(value) => set({ isActive: value })} />}
          </div>
          <p className="text-[11px] text-slate-500 sm:col-span-2">{t("type_hint")}</p>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>{t("close")}</Button>
          <Button size="sm" disabled={!valid || save.isPending} onClick={() => save.mutate()}>{t("save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
