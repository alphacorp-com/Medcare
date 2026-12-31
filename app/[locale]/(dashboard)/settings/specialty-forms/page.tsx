"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SettingsPageHeader, SettingsPill } from "@/components/settings/settings-ui";
import { apiFetch } from "@/lib/api-client";
import { FIELD_TYPES, MAX_FIELDS, type FieldType, type FormField } from "@/lib/records/specialty-forms";

// Settings > Specialty forms: the administrator defines the forms each service fills during a
// stay (docs/adr/0012). The API checks everything again.

interface TemplateRow {
  id: string;
  name: string;
  departmentId: string | null;
  departmentName: string | null;
  fields: FormField[];
  isActive: boolean;
}
// A field being edited: numbers and options stay text until the server parses them.
interface DraftField {
  key: number;
  id?: string;
  label: string;
  type: FieldType;
  required: boolean;
  unit: string;
  min: string;
  max: string;
  options: string;
}
interface Draft {
  id: string | null;
  name: string;
  departmentId: string;
  isActive: boolean;
  fields: DraftField[];
}

const KNOWN_ERRORS = new Set([
  "invalid_name", "invalid_department", "fields_required", "too_many_fields", "duplicate_field", "invalid_field", "invalid_label",
  "duplicate_label", "invalid_type", "invalid_bounds", "invalid_unit", "invalid_options", "name_taken", "template_not_found",
]);
const labelClass = "block text-[10px] font-bold uppercase text-slate-500";
const selectClass = "h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-blue-400";
let nextKey = 1;
const blankField = (): DraftField => ({ key: nextKey++, label: "", type: "text", required: false, unit: "", min: "", max: "", options: "" });
const toDraft = (t: TemplateRow): Draft => ({
  id: t.id,
  name: t.name,
  departmentId: t.departmentId ?? "",
  isActive: t.isActive,
  fields: t.fields.map((f) => ({ key: nextKey++, id: f.id, label: f.label, type: f.type, required: f.required, unit: f.unit ?? "", min: f.min?.toString() ?? "", max: f.max?.toString() ?? "", options: (f.options ?? []).join("\n") })),
});

export default function SpecialtyFormsSettingsPage() {
  const t = useTranslations("settings.specialtyForms");
  const tc = useTranslations("common");
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["specialty-form-templates", "all"],
    queryFn: () => apiFetch<{ data: TemplateRow[] }>("/api/v1/settings/specialty-forms?all=true"),
  });
  const { data: departments } = useQuery({
    queryKey: ["departments"],
    queryFn: () => apiFetch<{ data: { id: string; name: string }[] }>("/api/v1/departments"),
  });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  const setField = (key: number, patch: Partial<DraftField>) => setDraft((d) => d && { ...d, fields: d.fields.map((f) => (f.key === key ? { ...f, ...patch } : f)) });
  const move = (index: number, by: number) =>
    setDraft((d) => {
      if (!d || index + by < 0 || index + by >= d.fields.length) return d;
      const fields = [...d.fields];
      [fields[index], fields[index + by]] = [fields[index + by], fields[index]];
      return { ...d, fields };
    });

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const res = await fetch(draft.id ? `/api/v1/settings/specialty-forms/${draft.id}` : "/api/v1/settings/specialty-forms", {
        method: draft.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: draft.name,
          departmentId: draft.departmentId || null,
          isActive: draft.isActive,
          fields: draft.fields.map((f) => ({
            id: f.id, label: f.label, type: f.type, required: f.required,
            ...(f.type === "number" ? { unit: f.unit, min: f.min, max: f.max } : {}),
            ...(f.type === "choice" ? { options: f.options.split("\n").map((o) => o.trim()).filter(Boolean) } : {}),
          })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = typeof json.code === "string" && KNOWN_ERRORS.has(json.code) ? t(`errors.${json.code}`) : t("errors.save_failed");
        const row = json.field !== undefined && /^\d+$/.test(String(json.field)) ? Number(json.field) + 1 : null;
        toast.error(row ? t("errors.at_field", { row, message }) : message);
        return;
      }
      toast.success(t("saved"));
      setDraft(null);
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["specialty-form-templates"] })]);
    } catch {
      toast.error(t("errors.save_failed"));
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-slate-400" />;
  if (isError) return <p className="text-sm text-red-600">{t("load_error")}</p>;
  const templates = data?.data ?? [];

  if (draft) {
    return (
      <div className="space-y-6">
        <SettingsPageHeader title={draft.id ? t("edit_title") : t("new_title")} description={t("edit_description")} />
        <div className="space-y-4 rounded border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-4 @2xl:grid-cols-3">
            <label className="space-y-1">
              <span className={labelClass}>{t("name")}</span>
              <Input value={draft.name} maxLength={120} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="h-9 bg-white text-sm" />
            </label>
            <label className="space-y-1">
              <span className={labelClass}>{t("department")}</span>
              <select value={draft.departmentId} onChange={(e) => setDraft({ ...draft, departmentId: e.target.value })} className={selectClass}>
                <option value="">{t("all_departments")}</option>
                {(departments?.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
            <label className="flex items-end gap-2 pb-2 text-sm">
              <input type="checkbox" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />
              {t("is_active")}
            </label>
          </div>

          <div className="space-y-2">
            <p className={labelClass}>{t("fields")}</p>
            {draft.fields.map((field, index) => (
              <div key={field.key} className="space-y-2 rounded border border-slate-200 bg-slate-50/60 p-3">
                <div className="grid gap-2 @2xl:grid-cols-[1fr_11rem_auto_auto]">
                  <Input value={field.label} maxLength={120} placeholder={t("field_label")} aria-label={t("field_label")} onChange={(e) => setField(field.key, { label: e.target.value })} className="h-9 bg-white text-sm" />
                  <select value={field.type} aria-label={t("field_type")} onChange={(e) => setField(field.key, { type: e.target.value as FieldType })} className={selectClass}>
                    {FIELD_TYPES.map((type) => <option key={type} value={type}>{t(`types.${type}`)}</option>)}
                  </select>
                  <label className="flex items-center gap-1.5 text-xs">
                    <input type="checkbox" checked={field.required} onChange={(e) => setField(field.key, { required: e.target.checked })} />
                    {t("required")}
                  </label>
                  <div className="flex items-center gap-1">
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" disabled={index === 0} aria-label={t("move_up")} onClick={() => move(index, -1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" disabled={index === draft.fields.length - 1} aria-label={t("move_down")} onClick={() => move(index, 1)}><ArrowDown className="h-3.5 w-3.5" /></Button>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-red-600" disabled={draft.fields.length === 1} aria-label={t("remove_field")} onClick={() => setDraft({ ...draft, fields: draft.fields.filter((f) => f.key !== field.key) })}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                </div>
                {field.type === "number" && (
                  <div className="grid gap-2 @2xl:grid-cols-3">
                    <Input value={field.unit} maxLength={20} placeholder={t("unit")} aria-label={t("unit")} onChange={(e) => setField(field.key, { unit: e.target.value })} className="h-8 bg-white text-xs" />
                    <Input value={field.min} inputMode="decimal" placeholder={t("min")} aria-label={t("min")} onChange={(e) => setField(field.key, { min: e.target.value })} className="h-8 bg-white text-xs" />
                    <Input value={field.max} inputMode="decimal" placeholder={t("max")} aria-label={t("max")} onChange={(e) => setField(field.key, { max: e.target.value })} className="h-8 bg-white text-xs" />
                  </div>
                )}
                {field.type === "choice" && (
                  <textarea value={field.options} rows={3} placeholder={t("options_hint")} aria-label={t("options_hint")} onChange={(e) => setField(field.key, { options: e.target.value })} className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-blue-400" />
                )}
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" disabled={draft.fields.length >= MAX_FIELDS} onClick={() => setDraft({ ...draft, fields: [...draft.fields, blankField()] })}>
              <Plus className="h-3.5 w-3.5" /> {t("add_field")}
            </Button>
          </div>
          <p className="text-xs text-slate-500">{t("history_hint")}</p>
          <div className="flex gap-2">
            <Button size="sm" disabled={saving || draft.name.trim().length < 2} onClick={save}>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} {tc("save")}
            </Button>
            <Button size="sm" variant="outline" disabled={saving} onClick={() => setDraft(null)}>{tc("cancel")}</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SettingsPageHeader title={t("title")} description={t("description")} />
      <Button size="sm" onClick={() => setDraft({ id: null, name: "", departmentId: "", isActive: true, fields: [blankField()] })}>
        <Plus className="h-3.5 w-3.5" /> {t("new")}
      </Button>
      {templates.length === 0 ? (
        <p className="rounded border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">{t("empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
              <tr>{(["name", "department", "field_count", "status"] as const).map((key) => <th key={key} scope="col" className="px-4 py-2">{t(key)}</th>)}<th className="px-4 py-2" /></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {templates.map((template) => (
                <tr key={template.id}>
                  <td className="px-4 py-2 font-semibold text-slate-900">{template.name}</td>
                  <td className="px-4 py-2">{template.departmentName ?? t("all_departments")}</td>
                  <td className="px-4 py-2">{template.fields.length}</td>
                  <td className="px-4 py-2"><SettingsPill tone={template.isActive ? "green" : "slate"}>{template.isActive ? tc("active") : tc("inactive")}</SettingsPill></td>
                  <td className="px-4 py-2 text-right"><Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setDraft(toDraft(template))}>{tc("edit")}</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
