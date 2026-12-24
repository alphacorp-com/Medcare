"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Printer, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import { renderLabels } from "@/lib/logistics/labels";
import type { Article } from "./ArticleForm";
import { QueryState, useLogisticsError } from "./query-state";
import { PackagingChoice, ScanField, type BarcodeMatch } from "./scanner";

const JSON_HEADERS = { "Content-Type": "application/json" };
const isGtin = (code: string) => /^\d{14}$/.test(code);

// The codes of an article: scanned in (manufacturer codes), made here (internal code for articles
// that carry none), removed, and printed as labels.
export function ArticleBarcodes({ article, canUpdate }: { article: Article; canUpdate: boolean }) {
  const t = useTranslations("logistics.barcodes");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const [packagingId, setPackagingId] = useState("");
  const [copies, setCopies] = useState("12");
  const key = ["logistics", "barcodes", article.id];
  const query = useQuery({ queryKey: key, queryFn: () => apiFetch<{ data: BarcodeMatch[] }>(`/api/v1/logistics/barcodes?itemId=${article.id}`) });
  const codes = query.data?.data ?? [];
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  const onError = (error: unknown) => toast.error(message(error));

  const add = useMutation({
    mutationFn: (code: string) => apiFetch("/api/v1/logistics/barcodes", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ itemId: article.id, packagingId: packagingId || null, code }) }),
    onSuccess: refresh,
    onError,
  });
  const remove = useMutation({ mutationFn: (id: string) => apiFetch(`/api/v1/logistics/barcodes/${id}`, { method: "DELETE" }), onSuccess: refresh, onError });
  const internal = useMutation({
    mutationFn: () => apiFetch("/api/v1/logistics/barcodes/internal", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ itemId: article.id, packagingId: packagingId || null }) }),
    onSuccess: refresh,
    onError,
  });

  const print = (code: BarcodeMatch) => {
    const html = renderLabels({ title: article.name, subtitle: code.packaging ? `${code.packaging.name} (${code.packaging.unitsPerPackage})` : article.unit, code: code.code }, Number(copies) || 1);
    const win = html ? window.open("", "_blank") : null;
    if (!win) return void toast.error(t("print_blocked"));
    win.document.write(html!);
    win.document.close();
    win.focus();
    win.print();
  };

  return (
    <div className="space-y-3">
      <DialogHeader><DialogTitle>{t("title", { article: article.name })}</DialogTitle></DialogHeader>
      <p className="text-xs text-slate-500">{t("help")}</p>
      <QueryState isLoading={query.isLoading} error={query.error} isEmpty={codes.length === 0} emptyLabel={t("empty")} />
      {codes.map((code) => (
        <div key={code.id} className="flex items-center justify-between gap-2 rounded border border-slate-200 p-2 text-xs">
          <span>
            <span className="block font-mono font-medium">{code.code}</span>
            <span className="block text-slate-500">{isGtin(code.code) ? t("kind_gtin") : t("kind_internal")} · {code.packaging ? `${code.packaging.name} (${code.packaging.unitsPerPackage})` : t("stock_unit")}</span>
          </span>
          <span className="flex shrink-0 gap-1">
            <Button type="button" variant="outline" size="icon" className="h-8 w-8" aria-label={t("print", { code: code.code })} onClick={() => print(code)}><Printer className="h-3.5 w-3.5" /></Button>
            {canUpdate && <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={t("remove", { code: code.code })} disabled={remove.isPending} onClick={() => remove.mutate(code.id)}><Trash2 className="h-3.5 w-3.5" /></Button>}
          </span>
        </div>
      ))}
      <label className="flex items-center gap-2 text-xs text-slate-600">
        {t("copies")}
        <Input type="number" min={1} max={200} className="h-8 w-20 text-xs" value={copies} onChange={(e) => setCopies(e.target.value)} />
      </label>
      {canUpdate && (
        <div className="space-y-2 rounded-lg border border-slate-200 p-2">
          <p className="text-xs font-medium text-slate-700">{t("add_title")}</p>
          <PackagingChoice itemId={article.id} value={packagingId} onChange={setPackagingId} />
          <ScanField onScan={(raw) => add.mutate(raw)} disabled={add.isPending} />
          <Button type="button" variant="outline" size="sm" className="h-8 w-full text-xs" disabled={internal.isPending} onClick={() => internal.mutate()}>{t("make_internal")}</Button>
        </div>
      )}
    </div>
  );
}
