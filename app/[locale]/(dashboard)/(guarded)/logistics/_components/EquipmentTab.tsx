"use client";

import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";
import { useStockReferences } from "./ArticleForm";
import { JSON_HEADERS } from "./depots";
import { money } from "./money";
import { QueryState, useLogisticsError } from "./query-state";

const TYPES = ["pulse_oximeter", "oxygen_concentrator", "ventilator", "oxygen_cylinder_7500", "other"] as const;
const STATUSES = ["functional", "broken", "maintenance", "retired"] as const;

type Equipment = {
  id: string;
  code: string;
  type: (typeof TYPES)[number];
  label: string;
  status: (typeof STATUSES)[number];
  serialNumber: string | null;
  category: string | null;
  brand: string | null;
  model: string | null;
  acquiredAt: string | null;
  acquisitionCost: number | null;
  warrantyUntil: string | null;
  notes: string | null;
  supplier: { id: string; name: string } | null;
  storageLocation: { id: string; name: string } | null;
};

const KEY = ["logistics", "equipment"];
const selectClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs";
const day = (value: string | null) => (value ? value.slice(0, 10) : "");

export function EquipmentTab({ canCreate, canUpdate }: { canCreate: boolean; canUpdate: boolean }) {
  const t = useTranslations("logistics.equipment");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState<Equipment | "new" | null>(null);
  const query = useQuery({
    queryKey: [...KEY, { search, status }],
    queryFn: () => apiFetch<{ data: Equipment[] }>(`/api/v1/logistics/equipment?${new URLSearchParams({ ...(search.trim() ? { search: search.trim() } : {}), ...(status ? { status } : {}) })}`),
    placeholderData: keepPreviousData,
  });
  const rows = query.data?.data ?? [];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <Input aria-label={t("search")} placeholder={t("search")} value={search} onChange={(e) => setSearch(e.target.value)} className="h-9 w-64 text-xs" />
          <select aria-label={t("status")} value={status} onChange={(e) => setStatus(e.target.value)} className="flex h-9 rounded-md border border-slate-200 bg-white px-2 text-xs">
            <option value="">{t("all_statuses")}</option>
            {STATUSES.map((s) => <option key={s} value={s}>{t(`statuses.${s}`)}</option>)}
          </select>
        </div>
        {canCreate && <Button size="sm" className="h-9 text-xs" onClick={() => setEditing("new")}>{t("new")}</Button>}
      </div>
      <QueryState isLoading={query.isLoading} error={query.error} isEmpty={rows.length === 0} emptyLabel={t("empty")} />
      {rows.map((e) => (
        <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs">
          <div>
            <p className="text-sm font-semibold text-slate-900">{e.label} <span className="font-normal text-slate-500">· {e.code}</span></p>
            <p className="text-slate-600">
              {[e.category, [e.brand, e.model].filter(Boolean).join(" "), e.serialNumber && `${t("serial")} ${e.serialNumber}`, e.storageLocation?.name, e.supplier?.name, e.acquisitionCost !== null && money(e.acquisitionCost)].filter(Boolean).join(" · ")}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className={`rounded px-2 py-0.5 ${e.status === "functional" ? "bg-green-50 text-green-700" : e.status === "retired" ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-700"}`}>{t(`statuses.${e.status}`)}</span>
            {canUpdate && <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setEditing(e)}>{t("edit")}</Button>}
          </div>
        </div>
      ))}
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing === "new" ? t("new") : t("edit")}</DialogTitle></DialogHeader>
          {editing && <EquipmentForm equipment={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function EquipmentForm({ equipment, onDone }: { equipment: Equipment | null; onDone: () => void }) {
  const t = useTranslations("logistics.equipment");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const { depots, suppliers } = useStockReferences();
  const [form, setForm] = useState({
    code: equipment?.code ?? "",
    label: equipment?.label ?? "",
    type: equipment?.type ?? "other",
    status: equipment?.status ?? "functional",
    category: equipment?.category ?? "",
    brand: equipment?.brand ?? "",
    model: equipment?.model ?? "",
    serialNumber: equipment?.serialNumber ?? "",
    acquiredAt: day(equipment?.acquiredAt ?? null),
    acquisitionCost: equipment?.acquisitionCost === null || equipment === null ? "" : String(equipment.acquisitionCost),
    warrantyUntil: day(equipment?.warrantyUntil ?? null),
    supplierId: equipment?.supplier?.id ?? "",
    storageLocationId: equipment?.storageLocation?.id ?? "",
    notes: equipment?.notes ?? "",
  });
  const set = (field: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const save = useMutation({
    mutationFn: () => {
      const body = { ...form, acquiredAt: form.acquiredAt || null, warrantyUntil: form.warrantyUntil || null, acquisitionCost: form.acquisitionCost === "" ? null : Number(form.acquisitionCost), supplierId: form.supplierId || null, storageLocationId: form.storageLocationId || null };
      return apiFetch(equipment ? `/api/v1/logistics/equipment/${equipment.id}` : "/api/v1/logistics/equipment", { method: equipment ? "PATCH" : "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: KEY });
      onDone();
    },
    onError: (error) => toast.error(message(error)),
  });
  const text = (field: "code" | "label" | "category" | "brand" | "model" | "serialNumber" | "notes", max: number) => (
    <div className="space-y-1">
      <Label htmlFor={`eq-${field}`}>{t(`fields.${field}`)}</Label>
      <Input id={`eq-${field}`} value={form[field]} maxLength={max} onChange={set(field)} className="h-9 text-xs" />
    </div>
  );
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="grid gap-2 sm:grid-cols-2">
        {text("code", 40)}
        {text("label", 150)}
        <div className="space-y-1">
          <Label htmlFor="eq-type">{t("fields.type")}</Label>
          <select id="eq-type" value={form.type} onChange={set("type")} className={selectClass}>{TYPES.map((v) => <option key={v} value={v}>{t(`types.${v}`)}</option>)}</select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="eq-status">{t("fields.status")}</Label>
          <select id="eq-status" value={form.status} onChange={set("status")} className={selectClass}>{STATUSES.map((v) => <option key={v} value={v}>{t(`statuses.${v}`)}</option>)}</select>
        </div>
        {text("category", 60)}
        {text("brand", 80)}
        {text("model", 80)}
        {text("serialNumber", 80)}
        <div className="space-y-1"><Label htmlFor="eq-acquiredAt">{t("fields.acquiredAt")}</Label><Input id="eq-acquiredAt" type="date" value={form.acquiredAt} onChange={set("acquiredAt")} className="h-9 text-xs" /></div>
        <div className="space-y-1"><Label htmlFor="eq-cost">{t("fields.acquisitionCost")}</Label><Input id="eq-cost" inputMode="decimal" value={form.acquisitionCost} onChange={set("acquisitionCost")} className="h-9 text-xs" /></div>
        <div className="space-y-1"><Label htmlFor="eq-warranty">{t("fields.warrantyUntil")}</Label><Input id="eq-warranty" type="date" value={form.warrantyUntil} onChange={set("warrantyUntil")} className="h-9 text-xs" /></div>
        <div className="space-y-1">
          <Label htmlFor="eq-supplier">{t("fields.supplier")}</Label>
          <select id="eq-supplier" value={form.supplierId} onChange={set("supplierId")} className={selectClass}><option value="">—</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="eq-location">{t("fields.location")}</Label>
          <select id="eq-location" value={form.storageLocationId} onChange={set("storageLocationId")} className={selectClass}><option value="">—</option>{depots.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        </div>
      </div>
      {text("notes", 2000)}
      <Button type="submit" size="sm" className="h-9 text-xs" disabled={save.isPending}>{t("save")}</Button>
    </form>
  );
}
