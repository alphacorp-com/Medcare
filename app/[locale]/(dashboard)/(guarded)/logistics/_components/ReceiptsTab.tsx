"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import { ArticleLines, emptyLine, type LineDraft } from "./ArticleLines";
import { useStockReferences } from "./ArticleForm";
import { printDocument, useFacility } from "./print";
import { QueryState, useLogisticsError } from "./query-state";

type Origin = "purchase_order" | "direct_purchase" | "donation" | "allocation";
type ReceiptDetail = ReceiptRow & { reference: string | null; location: { name: string }; lines: { id: string; lotNumber: string; expiryDate: string | null; quantity: number; item: { name: string }; packaging: { name: string } | null }[] };
type ReceiptRow = { id: string; number: string; origin: Origin; reason: string | null; receivedAt: string; lineCount: number; supplier: { name: string } | null; order: { number: string } | null };

const KEY = ["logistics", "receipts"];
const selectClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs";

export function ReceiptsTab({ canCreate }: { canCreate: boolean }) {
  const t = useTranslations("logistics.receipts");
  const [withoutOrder, setWithoutOrder] = useState(false);
  const [creating, setCreating] = useState(false);
  const facility = useFacility();
  const message = useLogisticsError();
  const print = async (id: string) => {
    try {
      const { data: r } = await apiFetch<{ data: ReceiptDetail }>(`/api/v1/logistics/receipts/${id}`);
      const ok = printDocument({
        title: t("print.title"),
        number: r.number,
        facility,
        meta: [
          [t("print.date"), new Date(r.receivedAt).toLocaleDateString()],
          [t("origin_label"), t(`origin.${r.origin}`)],
          [t("print.depot"), r.location.name],
          ...(r.order ? ([[t("print.order"), r.order.number]] as [string, string][]) : []),
          ...(r.supplier ? ([[t("supplier"), r.supplier.name]] as [string, string][]) : []),
          ...(r.reference ? ([[t("reference"), r.reference]] as [string, string][]) : []),
          ...(r.reason ? ([[t("reason"), r.reason]] as [string, string][]) : []),
        ],
        columns: [{ label: t("print.article") }, { label: t("print.lot") }, { label: t("print.expiry") }, { label: t("print.quantity"), align: "right" }],
        rows: r.lines.map((l) => [l.item.name, l.lotNumber, l.expiryDate ? new Date(l.expiryDate).toLocaleDateString() : "", String(l.quantity)]),
        signatures: [t("print.received_by"), t("print.delivered_by")],
      });
      if (!ok) toast.error(t("print.blocked"));
    } catch (error) {
      toast.error(message(error));
    }
  };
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
          <Button size="sm" variant="outline" className="mt-2 h-7 text-xs" onClick={() => print(receipt.id)}><Printer className="mr-1.5 h-3 w-3" />{t("print.action")}</Button>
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
      <ArticleLines mode="entry" lines={lines} onChange={setLines} scan />
      <Button type="submit" className="w-full" disabled={save.isPending}>{t("save")}</Button>
    </form>
  );
}
