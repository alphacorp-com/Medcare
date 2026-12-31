"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { ClipboardList, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiFetch } from "@/lib/api-client";
import { useAppStore } from "@/lib/store/useAppStore";
import { displayValue, type FormField, type FormValue, type FormValues } from "@/lib/records/specialty-forms";
import { cn } from "@/lib/utils";

// Specialty forms of a stay (docs/adr/0012): list, fill, void. Every rule is enforced by the server.

interface FormEntryRow {
  id: string;
  templateName: string;
  fields: FormField[];
  values: FormValues;
  authorId: string;
  createdAt: string;
  voidedAt: string | null;
  voidedById: string | null;
  voidReason: string | null;
}
interface TemplateOption {
  id: string;
  name: string;
  departmentName: string | null;
  fields: FormField[];
}

const KNOWN_ERRORS = new Set(["stay_closed", "invalid_template", "field_required", "invalid_value", "out_of_bounds", "unknown_field", "empty_form", "reason_required", "already_voided", "form_not_found"]);
const selectClass = "flex h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400";

// `onChanged`: lets the page reload what it shows of the forms (timeline, printed record).
export function SpecialtyForms({ stayId, onChanged }: { stayId: string; onChanged?: () => void }) {
  const t = useTranslations("specialtyForms");
  const tc = useTranslations("common");
  const queryClient = useQueryClient();
  const hasPermission = useAppStore((state) => state.hasPermission);
  const queryKey = ["stay-forms", stayId];
  const { data, isLoading, isError } = useQuery({
    queryKey,
    queryFn: () => apiFetch<{ data: FormEntryRow[]; userNames: Record<string, string>; stayOpen: boolean }>(`/api/v1/stays/${stayId}/forms`),
  });
  const canFill = hasPermission("MODULE_CORE_PATIENT", "create") && data?.stayOpen === true;
  const canVoid = hasPermission("MODULE_CORE_PATIENT", "update");
  const [fillOpen, setFillOpen] = useState(false);
  const [voiding, setVoiding] = useState<FormEntryRow | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const errorMessage = (code: unknown) => (typeof code === "string" && KNOWN_ERRORS.has(code) ? t(`error_${code}`) : t("error_generic"));
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey });
    onChanged?.();
  };

  const voidEntry = async () => {
    if (!voiding) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/v1/stays/${stayId}/forms/${voiding.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(errorMessage(json.code));
        return;
      }
      toast.success(t("voided_toast"));
      setVoiding(null);
      setReason("");
      refresh();
    } catch {
      toast.error(t("error_generic"));
    } finally {
      setSaving(false);
    }
  };

  const entries = data?.data ?? [];
  const names = data?.userNames ?? {};
  return (
    <div className="space-y-3">
      {canFill && (
        <div className="flex justify-end">
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setFillOpen(true)}>
            <ClipboardList className="mr-2 h-3.5 w-3.5" /> {t("add")}
          </Button>
        </div>
      )}
      {isLoading ? (
        <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-slate-300" /></div>
      ) : isError ? (
        <p className="py-6 text-center text-xs text-red-600">{t("error_load")}</p>
      ) : entries.length === 0 ? (
        <p className="py-6 text-center text-xs italic text-slate-400">{t("empty")}</p>
      ) : (
        <ul className="space-y-3">
          {entries.map((entry) => (
            <li key={entry.id} className={cn("rounded-lg border border-slate-200 p-3 text-xs", entry.voidedAt && "bg-slate-50 text-slate-400")}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className={cn("font-bold text-slate-900", entry.voidedAt && "text-slate-400 line-through")}>{entry.templateName}</span>
                <span className="text-slate-500">{format(new Date(entry.createdAt), "dd/MM/yyyy HH:mm")} · {names[entry.authorId] ?? "—"}</span>
                {entry.voidedAt ? (
                  <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700">{t("voided", { by: (entry.voidedById && names[entry.voidedById]) || "—", reason: entry.voidReason ?? "" })}</span>
                ) : (
                  canVoid && <button type="button" className="ml-auto text-[11px] font-semibold text-red-600 hover:underline" onClick={() => setVoiding(entry)}>{t("void")}</button>
                )}
              </div>
              <dl className={cn("mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2", entry.voidedAt && "line-through")}>
                {entry.fields.map((field) => {
                  const shown = displayValue(field, entry.values[field.id], tc("yes"), tc("no"));
                  return shown === null ? null : (
                    <div key={field.id} className={cn("flex gap-2", field.type === "long_text" && "sm:col-span-2")}>
                      <dt className="shrink-0 text-slate-500">{field.label} :</dt>
                      <dd className="whitespace-pre-wrap font-medium">{shown}</dd>
                    </div>
                  );
                })}
              </dl>
            </li>
          ))}
        </ul>
      )}
      {fillOpen && <FillDialog stayId={stayId} onClose={() => setFillOpen(false)} onDone={refresh} errorMessage={errorMessage} />}
      {voiding && (
        <Dialog open onOpenChange={(open) => !open && setVoiding(null)}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader><DialogTitle>{t("void_title")}</DialogTitle></DialogHeader>
            <div className="space-y-2 text-xs">
              <p className="text-slate-500">{t("void_hint")}</p>
              <Input value={reason} maxLength={255} placeholder={t("void_reason")} onChange={(e) => setReason(e.target.value)} className="h-8 text-xs" />
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setVoiding(null)} disabled={saving}>{tc("cancel")}</Button>
              <Button size="sm" className="bg-red-600 hover:bg-red-700" disabled={saving || reason.trim().length < 3} onClick={voidEntry}>{t("void")}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function FillDialog({ stayId, onClose, onDone, errorMessage }: { stayId: string; onClose: () => void; onDone: () => void; errorMessage: (code: unknown) => string }) {
  const t = useTranslations("specialtyForms");
  const tc = useTranslations("common");
  const { data, isLoading } = useQuery({
    queryKey: ["specialty-form-templates", "active"],
    queryFn: () => apiFetch<{ data: TemplateOption[] }>("/api/v1/settings/specialty-forms"),
  });
  const templates = data?.data ?? [];
  const [templateId, setTemplateId] = useState("");
  const [values, setValues] = useState<Record<string, FormValue>>({});
  const [saving, setSaving] = useState(false);
  const template = templates.find((option) => option.id === templateId);
  const set = (id: string, value: FormValue) => setValues((v) => ({ ...v, [id]: value }));

  const save = async () => {
    if (!template) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/v1/stays/${stayId}/forms`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ templateId: template.id, values }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const label = template.fields.find((field) => field.id === json.field)?.label;
        toast.error(label ? `${label} : ${errorMessage(json.code)}` : errorMessage(json.code));
        return;
      }
      toast.success(t("saved_toast"));
      onDone();
      onClose();
    } catch {
      toast.error(t("error_generic"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>{t("add_title")}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-xs">
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-slate-300" />
          ) : templates.length === 0 ? (
            <p className="text-slate-500">{t("no_template")}</p>
          ) : (
            <label className="block space-y-1">
              <span className="block text-[10px] font-bold uppercase text-slate-500">{t("template")}</span>
              <select value={templateId} onChange={(e) => { setTemplateId(e.target.value); setValues({}); }} className={selectClass}>
                <option value="">{t("choose_template")}</option>
                {templates.map((option) => <option key={option.id} value={option.id}>{option.departmentName ? `${option.name} — ${option.departmentName}` : option.name}</option>)}
              </select>
            </label>
          )}
          {template?.fields.map((field) => {
            const value = values[field.id];
            const caption = <span className="block text-[10px] font-bold uppercase text-slate-500">{field.label}{field.unit ? ` (${field.unit})` : ""}{field.required ? " *" : ""}</span>;
            if (field.type === "checkbox") {
              return (
                <label key={field.id} className="flex items-center gap-2">
                  <input type="checkbox" checked={value === true} onChange={(e) => set(field.id, e.target.checked)} />
                  <span className="font-semibold">{field.label}{field.required ? " *" : ""}</span>
                </label>
              );
            }
            return (
              <label key={field.id} className="block space-y-1">
                {caption}
                {field.type === "long_text" ? (
                  <textarea value={typeof value === "string" ? value : ""} rows={3} maxLength={4000} onChange={(e) => set(field.id, e.target.value)} className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-blue-400" />
                ) : field.type === "choice" ? (
                  <select value={typeof value === "string" ? value : ""} onChange={(e) => set(field.id, e.target.value)} className={selectClass}>
                    <option value="">—</option>
                    {(field.options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}
                  </select>
                ) : (
                  <Input
                    type={field.type === "date" ? "date" : "text"}
                    inputMode={field.type === "number" ? "decimal" : undefined}
                    value={typeof value === "string" ? value : ""}
                    maxLength={255}
                    placeholder={field.type === "number" && (field.min !== undefined || field.max !== undefined) ? t("bounds", { min: field.min ?? "…", max: field.max ?? "…" }) : undefined}
                    onChange={(e) => set(field.id, e.target.value)}
                    className="h-8 text-xs"
                  />
                )}
              </label>
            );
          })}
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>{tc("cancel")}</Button>
          <Button size="sm" disabled={saving || !template} onClick={save}>
            {saving && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
            {tc("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
