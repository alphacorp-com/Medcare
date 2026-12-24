"use client";

import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import { addScannedLine } from "@/lib/logistics/scan-lines";
import type { Article } from "./ArticleForm";
import { ScanField, useScanHandler } from "./scanner";

type Packaging = { id: string; name: string; unitsPerPackage: number; isActive: boolean };

export type LineDraft = { itemId: string; packagingId: string; quantity: string; price: string; lotNumber: string; expiryDate: string };
export const emptyLine = (): LineDraft => ({ itemId: "", packagingId: "", quantity: "", price: "", lotNumber: "", expiryDate: "" });

const selectClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs";

// The facility's articles (first 200 by name): enough to pick from in an order or an entry form.
export function useArticleOptions() {
  const query = useQuery({
    queryKey: ["logistics", "article-options"],
    queryFn: () => apiFetch<{ data: Article[] }>("/api/v1/logistics/articles?page=1&pageSize=200&search="),
  });
  return query.data?.data ?? [];
}

// Lines of an order (mode "order": price) or of an entry without order (mode "entry": lot, expiry, cost).
// `packagings` false hides the packaging choice (stock-unit forms: internal requests, consumption).
// Mode "request": quantities only. `suggest` gives the supplier's last known price, used to fill an empty price.
// `scan` adds a barcode field: each scan adds one of the article (lot and expiry filled in mode "entry").
export function ArticleLines({ lines, onChange, mode, suggest, packagings = true, scan }: { lines: LineDraft[]; onChange: (lines: LineDraft[]) => void; mode: "order" | "entry" | "request"; packagings?: boolean; suggest?: (itemId: string, packagingId: string) => number | undefined; scan?: boolean }) {
  const t = useTranslations("logistics.lines");
  const articles = useArticleOptions();
  // Scans arrive faster than renders: each one starts from the lines the previous one produced.
  const latest = useRef(lines);
  useEffect(() => { latest.current = lines; }, [lines]);
  const scanner = useScanHandler({
    onMatch: (match, data) => {
      const next = addScannedLine(latest.current, { itemId: match.item.id, packagingId: match.packaging?.id ?? null }, data, mode === "entry", emptyLine)
        .map((line) => (line.itemId && line.price === "" && suggest ? { ...line, price: String(suggest(line.itemId, line.packagingId) ?? "") } : line));
      latest.current = next;
      onChange(next);
    },
  });
  const patch = (index: number, change: Partial<LineDraft>) =>
    onChange(
      lines.map((line, i) => {
        if (i !== index) return line;
        const next = { ...line, ...change };
        const suggested = ("itemId" in change || "packagingId" in change) && next.price === "" ? suggest?.(next.itemId, next.packagingId) : undefined;
        return suggested === undefined ? next : { ...next, price: String(suggested) };
      })
    );
  return (
    <div className="space-y-2">
      {scan && <ScanField onScan={scanner.handle} />}
      {scan && scanner.dialog}
      {lines.map((line, index) => (
        <div key={index} className="space-y-1.5 rounded-lg border border-slate-200 p-2">
          <div className="flex gap-2">
            <select aria-label={t("article")} className={selectClass} value={line.itemId} onChange={(e) => patch(index, { itemId: e.target.value, packagingId: "" })}>
              <option value="">{t("article")}</option>
              {articles.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            {lines.length > 1 && (
              <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label={t("remove")} onClick={() => onChange(lines.filter((_, i) => i !== index))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
          {packagings && <PackagingSelect itemId={line.itemId} value={line.packagingId} onChange={(packagingId) => patch(index, { packagingId })} />}
          <div className="grid grid-cols-2 gap-2">
            <Input aria-label={t("quantity")} placeholder={t("quantity")} inputMode="numeric" value={line.quantity} onChange={(e) => patch(index, { quantity: e.target.value })} />
            {mode !== "request" && <Input aria-label={mode === "order" ? t("unit_price") : t("unit_cost")} placeholder={mode === "order" ? t("unit_price") : t("unit_cost")} inputMode="decimal" value={line.price} onChange={(e) => patch(index, { price: e.target.value })} />}
            {mode === "entry" && (
              <>
                <Input aria-label={t("lot")} placeholder={t("lot")} value={line.lotNumber} onChange={(e) => patch(index, { lotNumber: e.target.value })} />
                <Input aria-label={t("expiry")} type="date" value={line.expiryDate} onChange={(e) => patch(index, { expiryDate: e.target.value })} />
              </>
            )}
          </div>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => onChange([...lines, emptyLine()])}>{t("add")}</Button>
    </div>
  );
}

function PackagingSelect({ itemId, value, onChange }: { itemId: string; value: string; onChange: (id: string) => void }) {
  const t = useTranslations("logistics.lines");
  const query = useQuery({
    queryKey: ["logistics", "packagings", itemId],
    queryFn: () => apiFetch<{ data: Packaging[] }>(`/api/v1/logistics/articles/${itemId}/packagings`),
    enabled: Boolean(itemId),
  });
  const packagings = (query.data?.data ?? []).filter((p) => p.isActive);
  if (!itemId || packagings.length === 0) return null;
  return (
    <select aria-label={t("packaging")} className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t("stock_unit")}</option>
      {packagings.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.unitsPerPackage})</option>)}
    </select>
  );
}
