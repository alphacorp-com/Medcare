"use client";

import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PatientSearchAutocomplete } from "@/components/shared/patient-search-autocomplete";
import { ApiError, apiFetch } from "@/lib/api-client";
import { MAX_EXTERNAL_PRESCRIBER, SALE_BASES, saleArticleError, saleTotal, type SaleBasis } from "@/lib/pharmacy/direct-sale";
import { MAX_LINE_QUANTITY, MAX_PRESCRIPTION_LINES } from "@/lib/stock/prescription-items";
import type { InventoryRow } from "../types";

// Direct sale over the counter (docs/adr/0017). The server checks everything again
// (POST /api/v1/pharmacy/direct-sales): this form only helps to fill a valid sale.

type Line = { key: number; inventoryId: string; quantity: string };
type SaleResponse = { data: { id: string; invoiceId: string | null; total: number; billed: boolean } };

const KNOWN_ERRORS = new Set([
  "invalid_body", "invalid_patient", "invalid_basis", "external_prescriber_required", "external_prescriber_too_long", "no_lines", "too_many_lines",
  "invalid_line", "invalid_quantity", "duplicate_article", "patient_not_found", "article_not_found", "article_not_sellable", "price_missing",
  "insufficient_stock", "billing_failed",
]);

const inputClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-1 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400";
const labelClass = "text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1 block";

export function DirectSaleSheet({ open, onOpenChange, inventory, onSold }: { open: boolean; onOpenChange: (open: boolean) => void; inventory: InventoryRow[]; onSold: () => void }) {
  const t = useTranslations("pharmacy.direct_sale");
  const tc = useTranslations("common");
  const [patientId, setPatientId] = useState<string | null>(null);
  const [basis, setBasis] = useState<SaleBasis>("no_prescription");
  const [externalPrescriber, setExternalPrescriber] = useState("");
  const [lines, setLines] = useState<Line[]>([{ key: 0, inventoryId: "", quantity: "1" }]);
  const [nextKey, setNextKey] = useState(1);
  const [error, setError] = useState<string | null>(null);

  // Articles that can be sold now: the same rule as the server, for one unit.
  const sellable = useMemo(
    () => inventory.filter((a) => saleArticleError(a, 1, a.dispensableStock) === null).sort((a, b) => a.name.localeCompare(b.name)),
    [inventory]
  );
  const articleById = useMemo(() => new Map(sellable.map((a) => [a.id, a])), [sellable]);

  const reset = () => {
    setPatientId(null);
    setBasis("no_prescription");
    setExternalPrescriber("");
    setLines([{ key: nextKey, inventoryId: "", quantity: "1" }]);
    setNextKey(nextKey + 1);
    setError(null);
  };

  const filled = lines.filter((line) => line.inventoryId).map((line) => ({ ...line, article: articleById.get(line.inventoryId), units: Number(line.quantity) }));
  const total = saleTotal(filled.filter((l) => l.article && Number.isInteger(l.units) && l.units > 0).map((l) => ({ quantity: l.units, unitPrice: l.article!.unitPrice ?? 0 })));
  const updateLine = (key: number, patch: Partial<Line>) => setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));

  const save = useMutation({
    mutationFn: () =>
      apiFetch<SaleResponse>("/api/v1/pharmacy/direct-sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId,
          basis,
          externalPrescriber: basis === "external_prescription" ? externalPrescriber : undefined,
          lines: filled.map((line) => ({ inventoryId: line.inventoryId, quantity: line.units })),
        }),
      }),
    onSuccess: ({ data }) => {
      toast.success(data.billed ? t("success", { total: data.total.toLocaleString() }) : t("success_unbilled"));
      onSold();
      onOpenChange(false);
      reset();
    },
    onError: (err) => {
      // A permission refusal already comes as a full bilingual sentence.
      if (err instanceof ApiError && err.status === 403) return setError(err.message);
      setError(t(err instanceof ApiError && KNOWN_ERRORS.has(err.message) ? `errors.${err.message}` : "errors.unknown"));
    },
  });

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (filled.length === 0) return setError(t("errors.no_lines"));
    if (filled.some((line) => !Number.isInteger(line.units) || line.units < 1)) return setError(t("errors.invalid_quantity"));
    save.mutate();
  };

  return (
    <Sheet open={open} onOpenChange={(next) => { onOpenChange(next); if (!next) reset(); }}>
      <SheetContent className="sm:max-w-lg w-full right-0 p-0 flex flex-col bg-slate-50 border-l border-slate-200">
        <SheetHeader className="p-4 border-b border-slate-200 bg-white shrink-0">
          <SheetTitle className="text-lg">{t("title")}</SheetTitle>
          <SheetDescription className="text-xs">{t("description")}</SheetDescription>
        </SheetHeader>

        <form onSubmit={submit} className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {error && <div role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2">{error}</div>}

            <div>
              <span className={labelClass}>{t("customer")}</span>
              <PatientSearchAutocomplete className="h-9 text-xs" onSelect={(patient) => setPatientId(patient?.id ?? null)} />
              <p className="mt-1 text-[11px] text-slate-500">{patientId ? t("customer_patient") : t("customer_hint")}</p>
            </div>

            <fieldset>
              <legend className={labelClass}>{t("basis")}</legend>
              <div className="grid grid-cols-2 gap-2">
                {SALE_BASES.map((value) => (
                  <label key={value} className={`cursor-pointer rounded border bg-white p-2 text-center text-xs font-semibold shadow-sm ${basis === value ? "border-blue-400 ring-1 ring-blue-300 text-slate-900" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                    <input type="radio" name="sale-basis" className="sr-only" checked={basis === value} onChange={() => setBasis(value)} />
                    {t(`basis_${value}`)}
                  </label>
                ))}
              </div>
            </fieldset>

            {basis === "external_prescription" && (
              <div>
                <label className={labelClass} htmlFor="sale-prescriber">{t("external_prescriber")}</label>
                <input id="sale-prescriber" className={inputClass} required maxLength={MAX_EXTERNAL_PRESCRIBER} value={externalPrescriber} onChange={(e) => setExternalPrescriber(e.target.value)} />
              </div>
            )}

            <div className="space-y-2">
              <span className={labelClass}>{t("articles")}</span>
              {sellable.length === 0 && <p className="text-xs text-amber-700">{t("no_sellable")}</p>}
              {lines.map((line) => {
                const article = articleById.get(line.inventoryId);
                const taken = new Set(lines.filter((other) => other.key !== line.key).map((other) => other.inventoryId));
                return (
                  <div key={line.key} className="rounded border border-slate-200 bg-white p-2 space-y-1">
                    <div className="flex gap-2">
                      <select aria-label={t("article")} className={inputClass} value={line.inventoryId} onChange={(e) => updateLine(line.key, { inventoryId: e.target.value })}>
                        <option value="">{t("choose_article")}</option>
                        {sellable.filter((a) => !taken.has(a.id)).map((a) => (
                          <option key={a.id} value={a.id}>{a.name}</option>
                        ))}
                      </select>
                      <input aria-label={t("quantity")} type="number" inputMode="numeric" min={1} max={Math.min(article?.dispensableStock ?? MAX_LINE_QUANTITY, MAX_LINE_QUANTITY)} step={1} className={`${inputClass} w-20`} value={line.quantity} onChange={(e) => updateLine(line.key, { quantity: e.target.value })} />
                      <Button type="button" variant="outline" size="icon" className="h-9 w-9 shrink-0" aria-label={t("remove_line")} disabled={lines.length === 1} onClick={() => setLines((current) => current.filter((other) => other.key !== line.key))}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    {article && (
                      <p className="text-[11px] text-slate-500">
                        {t("line_detail", { price: (article.unitPrice ?? 0).toLocaleString(), available: article.dispensableStock.toLocaleString(), unit: article.unit || "" })}
                      </p>
                    )}
                  </div>
                );
              })}
              <Button type="button" variant="outline" size="sm" className="h-8 text-xs" disabled={lines.length >= MAX_PRESCRIPTION_LINES || lines.length >= sellable.length} onClick={() => { setLines((current) => [...current, { key: nextKey, inventoryId: "", quantity: "1" }]); setNextKey(nextKey + 1); }}>
                <Plus className="mr-1 h-3.5 w-3.5" /> {t("add_line")}
              </Button>
            </div>

            <p className="rounded border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800">{t("responsibility")}</p>
          </div>

          <SheetFooter className="p-4 border-t border-slate-200 bg-white shrink-0 flex-row items-center justify-between sm:justify-between">
            <div className="flex flex-col">
              <span className="text-[9px] uppercase font-bold text-slate-500 tracking-wider">{t("total")}</span>
              <span className="text-sm font-bold text-slate-900">{total.toLocaleString()} <span className="text-[10px]">XAF</span></span>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" className="text-xs h-8" onClick={() => onOpenChange(false)}>{tc("cancel")}</Button>
              <Button type="submit" size="sm" disabled={save.isPending} className="bg-blue-600 hover:bg-blue-700 text-white text-xs h-8">
                {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-2" /> : null}
                {t("submit")}
              </Button>
            </div>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
