"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import { ArticleLines, emptyLine, type LineDraft } from "./ArticleLines";
import { useStockReferences } from "./ArticleForm";
import { QueryState, useLogisticsError } from "./query-state";

type Origin = "purchase_order" | "direct_purchase" | "donation" | "allocation";
type ReceiptRow = { id: string; number: string; origin: Origin; reason: string | null; receivedAt: string; lineCount: number; supplier: { name: string } | null; order: { number: string } | null };

const KEY = ["logistics", "receipts"];
const selectClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs";

export function ReceiptsTab({ canCreate }: { canCreate: boolean }) {
  const t = useTranslations("logistics.receipts");
  const [withoutOrder, setWithoutOrder] = useState(false);
  const [creating, setCreating] = useState(false);
  const query = useQuery({ queryKey: [...KEY, withoutOrder], queryFn: () => apiFetch<{ data: ReceiptRow[] }>(`/api/v1/logistics/receipts${withoutOrder ? "?withoutOrder=1" : ""}`) });
  const receipts = query.data?.data ?? [];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {canCreate && <Button size="sm" className="h-8 text-xs" onClick={() => setCreating(true)}>{t("new_direct")}</Button>}
        <Button size="sm" variant={withoutOrder ? "default" : "outline"} className="h-8 text-xs" aria-pressed={withoutOrder} onClick={() => setWithoutOrder(!withoutOrder)}>{t("only_without_order")}</Button>
      </div>
      <QueryState isLoading={query.isLoading} error={query.error} isEmpty={receipts.length === 0} emptyLabel={t("empty")} />
      {receipts.map((receipt) => (
        <div key={receipt.id} className="rounded-lg border border-slate-200 bg-white p-3">
          <p className="text-sm font-semibold text-slate-900">{receipt.number} · {t(`origin.${receipt.origin}`)}</p>
          <p className="text-xs text-slate-500">
            {new Date(receipt.receivedAt).toLocaleDateString()} · {receipt.order?.number ?? receipt.supplier?.name ?? "—"} · {t("lines_count", { count: receipt.lineCount })}
          </p>
          {receipt.reason && <p className="text-xs text-slate-600">{receipt.reason}</p>}
        </div>
      ))}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
          <DirectReceiptForm onDone={() => setCreating(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DirectReceiptForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations("logistics.receipts");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const { suppliers } = useStockReferences();
  const [origin, setOrigin] = useState<Exclude<Origin, "purchase_order">>("direct_purchase");
  const [reason, setReason] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [reference, setReference] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([emptyLine()]);
  const save = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/logistics/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin,
          reason,
          supplierId: supplierId || null,
          reference: reference || null,
          lines: lines.map((l) => ({ itemId: l.itemId, packagingId: l.packagingId || null, quantity: Number(l.quantity), unitCost: l.price === "" ? null : Number(l.price), lotNumber: l.lotNumber, expiryDate: l.expiryDate || null })),
        }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: KEY });
      await queryClient.invalidateQueries({ queryKey: ["logistics", "articles"] });
      onDone();
    },
    onError: (error) => toast.error(message(error)),
  });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <DialogHeader><DialogTitle>{t("new_direct")}</DialogTitle></DialogHeader>
      <p className="text-xs text-slate-500">{t("direct_help")}</p>
      <select aria-label={t("origin_label")} className={selectClass} value={origin} onChange={(e) => setOrigin(e.target.value as typeof origin)}>
        {(["direct_purchase", "donation", "allocation"] as const).map((o) => <option key={o} value={o}>{t(`origin.${o}`)}</option>)}
      </select>
      <Input aria-label={t("reason")} placeholder={t("reason")} value={reason} onChange={(e) => setReason(e.target.value)} required />
      <select aria-label={t("supplier")} className={selectClass} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
        <option value="">{t("supplier_none")}</option>
        {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <Input aria-label={t("reference")} placeholder={t("reference")} value={reference} onChange={(e) => setReference(e.target.value)} />
      <ArticleLines mode="entry" lines={lines} onChange={setLines} />
      <Button type="submit" className="w-full" disabled={save.isPending}>{t("save")}</Button>
    </form>
  );
}
