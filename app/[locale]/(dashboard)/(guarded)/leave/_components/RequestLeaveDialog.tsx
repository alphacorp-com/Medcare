"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, jsonInit, selectClass } from "@/components/programs/form-bits";
import { apiFetch } from "@/lib/api-client";
import { STAFF_CADRES_BY_CODE } from "@/lib/hr/cadres";
import { countLeaveDays } from "@/lib/hr/leave";
import { LEAVE_KEYS, useLeaveError, type LeaveType } from "./shared";

type StaffOption = { id: string; fullName: string; cadre: string };

// Asks for a leave: for oneself, or (`forOthers`, MODULE_HR create) for someone of the staff
// register, e.g. a driver who has no account. The server decides; this only collects.
export function RequestLeaveDialog({ forOthers, onClose }: { forOthers: boolean; onClose: () => void }) {
  const t = useTranslations("leave");
  const leaveError = useLeaveError();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ staffMemberId: "", leaveTypeId: "", startDate: "", endDate: "", reason: "" });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));

  const types = useQuery({ queryKey: [LEAVE_KEYS.types], queryFn: () => apiFetch<{ data: LeaveType[] }>("/api/v1/hr/leave/types") });
  const staff = useQuery({ queryKey: ["leave-staff"], queryFn: () => apiFetch<{ data: StaffOption[] }>("/api/v1/hr/leave/staff"), enabled: forOthers });
  const activeTypes = (types.data?.data ?? []).filter((type) => type.isActive);
  const type = activeTypes.find((candidate) => candidate.id === form.leaveTypeId);

  const validPeriod = Boolean(form.startDate && form.endDate && form.endDate >= form.startDate);
  // Same count as the server's, shown before sending.
  const days = validPeriod && type ? countLeaveDays(new Date(`${form.startDate}T00:00:00.000Z`), new Date(`${form.endDate}T00:00:00.000Z`), type.dayCount) : null;

  const save = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/hr/leave/requests", jsonInit("POST", { leaveTypeId: form.leaveTypeId, startDate: form.startDate, endDate: form.endDate, reason: form.reason, ...(forOthers ? { staffMemberId: form.staffMemberId } : {}) })),
    onSuccess: () => {
      toast.success(t("request_sent"));
      for (const key of [LEAVE_KEYS.me, LEAVE_KEYS.requests, LEAVE_KEYS.balances]) queryClient.invalidateQueries({ queryKey: [key] });
      onClose();
    },
    onError: (error) => toast.error(leaveError(error)),
  });
  const ready = Boolean(type && validPeriod && days && (!forOthers || form.staffMemberId));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader><DialogTitle>{forOthers ? t("file_for_someone") : t("request_leave")}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {forOthers && (
            <Field label={t("staff_member")} className="sm:col-span-2">
              <select value={form.staffMemberId} onChange={(e) => set({ staffMemberId: e.target.value })} className={selectClass}>
                <option value="">{t("choose")}</option>
                {(staff.data?.data ?? []).map((member) => (
                  <option key={member.id} value={member.id}>{member.fullName} — {STAFF_CADRES_BY_CODE.get(member.cadre)?.label ?? member.cadre}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label={t("leave_type")} className="sm:col-span-2">
            <select value={form.leaveTypeId} onChange={(e) => set({ leaveTypeId: e.target.value })} className={selectClass}>
              <option value="">{t("choose")}</option>
              {activeTypes.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select>
          </Field>
          <Field label={t("start_date")}><Input type="date" value={form.startDate} onChange={(e) => set({ startDate: e.target.value, endDate: form.endDate && form.endDate < e.target.value ? e.target.value : form.endDate })} className="h-8 text-xs" /></Field>
          <Field label={t("end_date")}><Input type="date" value={form.endDate} min={form.startDate || undefined} onChange={(e) => set({ endDate: e.target.value })} className="h-8 text-xs" /></Field>
          <Field label={t("reason")} className="sm:col-span-2">
            <textarea value={form.reason} maxLength={500} onChange={(e) => set({ reason: e.target.value })} rows={3} className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400" />
          </Field>
          <div className="space-y-1 text-[11px] text-slate-600 sm:col-span-2">
            {days !== null && <p className="font-semibold text-slate-800">{days === 0 ? t("no_days_hint") : t("days_counted", { count: days })}</p>}
            {type && <p>{type.dayCount === "working_days" ? t("count_working_days") : t("count_calendar")}</p>}
            {type?.requiresDocument && <p className="text-amber-700">{t("document_required_hint")}</p>}
            {type?.confidential && <p>{t("confidential_hint")}</p>}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>{t("close")}</Button>
          <Button size="sm" disabled={!ready || save.isPending} onClick={() => save.mutate()}>{t("send_request")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
