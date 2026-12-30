"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { format } from "date-fns";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useConfirm } from "@/components/providers/confirm-provider";
import { useAppStore } from "@/lib/store/useAppStore";
import { ADMINISTRATION_STATUSES, isStayOpen, type AdministrationStatus } from "@/lib/nursing/administration";
import { cn } from "@/lib/utils";
import type { StayAdministration, StayDetail, StayPrescription } from "../types";

// Medication administration record of a stay (docs/adr/0010): the doses given, refused or not
// given for each prescribed line. Every rule is enforced by the server; this only collects input.

const KNOWN_ERRORS = new Set([
  "stay_closed", "invalid_prescription", "prescription_not_active", "invalid_line", "invalid_status", "invalid_date", "future_date",
  "before_prescription", "invalid_dose", "invalid_reason", "invalid_notes", "reason_required", "already_voided", "administration_not_found",
]);

const selectClass = "flex h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400";
// Value of a datetime-local input for the browser's current time.
const localNow = () => format(new Date(), "yyyy-MM-dd'T'HH:mm");

export interface AdministrationTarget {
  prescription: StayPrescription;
  lineIndex: number;
}

// Doses of one prescribed line that still count (voided entries left out), latest first.
export const dosesOfLine = (administrations: StayAdministration[], prescriptionId: string, lineIndex: number) =>
  administrations.filter((dose) => dose.prescriptionId === prescriptionId && dose.lineIndex === lineIndex && !dose.voidedAt);

export function useAdministrationRights(stay: StayDetail) {
  const hasPermission = useAppStore((state) => state.hasPermission);
  return {
    canRecord: hasPermission("MODULE_CORE_PATIENT", "create") && isStayOpen(stay.status),
    canVoid: hasPermission("MODULE_CORE_PATIENT", "update"),
  };
}

function useErrorMessage() {
  const t = useTranslations("admissions");
  return (code: unknown) => (typeof code === "string" && KNOWN_ERRORS.has(code) ? t(`mar_error_${code}`) : t("error_save"));
}

// Under a prescribed line: how many doses were given, the last one, and the record button.
export function LineAdministration({ stay, target, canRecord, onRecord }: { stay: StayDetail; target: AdministrationTarget; canRecord: boolean; onRecord: (target: AdministrationTarget) => void }) {
  const t = useTranslations("admissions");
  const doses = dosesOfLine(stay.medicationAdministrations ?? [], target.prescription.id, target.lineIndex);
  const given = doses.filter((dose) => dose.status === "given");
  const last = given[0];
  return (
    <div className="ml-3.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
      <span>
        {given.length === 0
          ? t("mar_no_dose")
          : t("mar_summary", { count: given.length, at: format(new Date(last.administeredAt), "dd/MM HH:mm"), by: stay.userNames?.[last.recordedById] ?? "—" })}
      </span>
      {canRecord && target.prescription.status !== "cancelled" && target.prescription.status !== "expired" && (
        <button type="button" className="font-semibold text-blue-600 hover:underline" onClick={() => onRecord(target)}>{t("mar_record")}</button>
      )}
    </div>
  );
}

export function AdministrationDialog({ stay, target, onClose, onChanged }: { stay: StayDetail; target: AdministrationTarget; onClose: () => void; onChanged: () => void }) {
  const t = useTranslations("admissions");
  const tc = useTranslations("common");
  const confirm = useConfirm();
  const errorMessage = useErrorMessage();
  const line = target.prescription.items?.[target.lineIndex];
  const [form, setForm] = useState({ status: "given" as AdministrationStatus, administeredAt: localNow(), dose: line?.dosage ?? "", reason: "", notes: "" });
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const reasonNeeded = form.status !== "given";

  const send = async (confirmRepeat: boolean): Promise<void> => {
    const res = await fetch(`/api/v1/stays/${stay.id}/administrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prescriptionId: target.prescription.id,
        lineIndex: target.lineIndex,
        status: form.status,
        administeredAt: form.administeredAt ? new Date(form.administeredAt).toISOString() : undefined,
        dose: form.dose,
        reason: form.reason,
        notes: form.notes,
        confirmRepeat,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 409 && json.code === "recent_dose" && !confirmRepeat) {
      const at = json.lastGivenAt ? format(new Date(json.lastGivenAt), "HH:mm") : "";
      if (await confirm({ message: t("mar_repeat_confirm", { at }), tone: "danger" })) return send(true);
      return;
    }
    if (!res.ok) {
      toast.error(errorMessage(json.code));
      return;
    }
    toast.success(t("mar_saved"));
    onChanged();
    onClose();
  };
  const save = async () => {
    setSaving(true);
    try {
      await send(false);
    } catch {
      toast.error(t("error_save"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{t("mar_dialog_title")}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-xs">
          <p>
            <span className="font-bold text-slate-900">{line?.drug}</span>
            {line?.dosage ? <span className="text-slate-500"> — {line.dosage}</span> : null}
            {line?.frequency ? <span className="text-slate-500"> · {line.frequency}</span> : null}
          </p>
          {target.prescription.status !== "dispensed" && <p className="rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-amber-800">{t("mar_not_dispensed")}</p>}
          <label className="block space-y-1">
            <span className="block text-[10px] font-bold uppercase text-slate-500">{t("mar_status")}</span>
            <select value={form.status} onChange={(e) => set({ status: e.target.value as AdministrationStatus })} className={selectClass}>
              {ADMINISTRATION_STATUSES.map((status) => <option key={status} value={status}>{t(`mar_status_${status}`)}</option>)}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="block text-[10px] font-bold uppercase text-slate-500">{t("mar_time")}</span>
            <Input type="datetime-local" value={form.administeredAt} max={localNow()} onChange={(e) => set({ administeredAt: e.target.value })} className="h-8 text-xs" />
          </label>
          {form.status === "given" ? (
            <label className="block space-y-1">
              <span className="block text-[10px] font-bold uppercase text-slate-500">{t("mar_dose")}</span>
              <Input value={form.dose} maxLength={255} onChange={(e) => set({ dose: e.target.value })} className="h-8 text-xs" />
            </label>
          ) : (
            <label className="block space-y-1">
              <span className="block text-[10px] font-bold uppercase text-slate-500">{t("mar_reason")}</span>
              <Input value={form.reason} maxLength={255} onChange={(e) => set({ reason: e.target.value })} className="h-8 text-xs" />
            </label>
          )}
          <label className="block space-y-1">
            <span className="block text-[10px] font-bold uppercase text-slate-500">{t("mar_notes")}</span>
            <Input value={form.notes} maxLength={500} onChange={(e) => set({ notes: e.target.value })} className="h-8 text-xs" />
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>{tc("cancel")}</Button>
          <Button size="sm" disabled={saving || !form.administeredAt || (reasonNeeded && form.reason.trim().length < 3)} onClick={save}>
            {saving && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
            {tc("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Every entry of the stay, latest first; voided ones stay visible, struck out.
export function AdministrationHistory({ stay, canVoid, onChanged }: { stay: StayDetail; canVoid: boolean; onChanged: () => void }) {
  const t = useTranslations("admissions");
  const tc = useTranslations("common");
  const errorMessage = useErrorMessage();
  const [voiding, setVoiding] = useState<StayAdministration | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const administrations = stay.medicationAdministrations ?? [];
  if (administrations.length === 0) return null;

  const voidEntry = async () => {
    if (!voiding) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/v1/stays/${stay.id}/administrations/${voiding.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(errorMessage(json.code));
        return;
      }
      toast.success(t("mar_voided_toast"));
      setVoiding(null);
      setReason("");
      onChanged();
    } catch {
      toast.error(t("error_save"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="border-t border-slate-100 px-6 py-4">
      <h3 className="mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">{t("mar_history")}</h3>
      <ul className="divide-y divide-slate-100 text-xs">
        {administrations.map((dose) => (
          <li key={dose.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 py-2", dose.voidedAt && "text-slate-400")}>
            <span className="font-mono text-[10px] text-slate-400">{format(new Date(dose.administeredAt), "dd/MM/yyyy HH:mm")}</span>
            <span className={cn("font-semibold text-slate-900", dose.voidedAt && "text-slate-400 line-through")}>{dose.drugName}</span>
            <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-bold", dose.voidedAt ? "bg-slate-100 text-slate-500" : dose.status === "given" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800")}>
              {t(`mar_status_${dose.status}`)}
            </span>
            {dose.dose && <span className={cn(dose.voidedAt && "line-through")}>{dose.dose}</span>}
            {dose.reason && <span className="italic">{dose.reason}</span>}
            {dose.notes && <span className="text-slate-500">{dose.notes}</span>}
            <span className="text-slate-500">{stay.userNames?.[dose.recordedById] ?? "—"}</span>
            {dose.voidedAt ? (
              <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                {t("mar_voided", { by: (dose.voidedById && stay.userNames?.[dose.voidedById]) || "—", reason: dose.voidReason ?? "" })}
              </span>
            ) : (
              canVoid && <button type="button" className="ml-auto text-[11px] font-semibold text-red-600 hover:underline" onClick={() => setVoiding(dose)}>{t("mar_void")}</button>
            )}
          </li>
        ))}
      </ul>
      {voiding && (
        <Dialog open onOpenChange={(open) => !open && setVoiding(null)}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader><DialogTitle>{t("mar_void_title")}</DialogTitle></DialogHeader>
            <div className="space-y-2 text-xs">
              <p className="text-slate-500">{t("mar_void_hint")}</p>
              <Input value={reason} maxLength={255} placeholder={t("mar_void_reason")} onChange={(e) => setReason(e.target.value)} className="h-8 text-xs" />
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setVoiding(null)} disabled={saving}>{tc("cancel")}</Button>
              <Button size="sm" className="bg-red-600 hover:bg-red-700" disabled={saving || reason.trim().length < 3} onClick={voidEntry}>{t("mar_void")}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
