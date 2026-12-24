"use client";

import { useEffect, useRef, useState } from "react";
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
import { useSupplierPrices } from "./supplier-prices";
import { receiptTarget } from "@/lib/logistics/scan-lines";
import { ScanField, useScanHandler } from "./scanner";
import { QueryState, useLogisticsError } from "./query-state";

type Status = "draft" | "approved" | "partially_received" | "received" | "closed" | "cancelled";
type OrderRow = { id: string; number: string; status: Status; createdAt: string; total: number; lineCount: number; supplier: { id: string; name: string } };
type OrderLine = { id: string; itemId: string; packagingId: string | null; quantity: number; unitPrice: number; unitsPerPackage: number; receivedUnits: number; orderedUnits: number; item: { name: string }; packaging: { name: string } | null };
type Proposal = { itemId: string; name: string; quantity: number };
type OrderDetail = OrderRow & { notes: string | null; expectedAt: string | null; closeReason: string | null; lines: OrderLine[] };

export const ORDERS_KEY = ["logistics", "orders"];
const JSON_HEADERS = { "Content-Type": "application/json" };
const selectClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs";
const money = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 2 });

export function OrdersTab({ canCreate, canUpdate, canApprove }: { canCreate: boolean; canUpdate: boolean; canApprove: boolean }) {
  const t = useTranslations("logistics.orders");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const query = useQuery({ queryKey: ORDERS_KEY, queryFn: () => apiFetch<{ data: OrderRow[] }>("/api/v1/logistics/purchase-orders") });
  const orders = query.data?.data ?? [];
  return (
    <div className="space-y-2">
      {canCreate && <Button size="sm" className="h-8 text-xs" onClick={() => setCreating(true)}>{t("new")}</Button>}
      <QueryState isLoading={query.isLoading} error={query.error} isEmpty={orders.length === 0} emptyLabel={t("empty")} />
      {orders.map((order) => (
        <button key={order.id} type="button" onClick={() => setOpenId(order.id)} className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white p-3 text-left hover:bg-slate-50">
          <span>
            <span className="block text-sm font-semibold text-slate-900">{order.number} · {order.supplier.name}</span>
            <span className="block text-xs text-slate-500">{new Date(order.createdAt).toLocaleDateString()} · {t("lines_count", { count: order.lineCount })}</span>
          </span>
          <span className="text-right">
            <span className="block text-sm font-medium">{money(order.total)}</span>
            <span className="block text-xs text-slate-500">{t(`status.${order.status}`)}</span>
          </span>
        </button>
      ))}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
          <OrderForm onDone={() => setCreating(false)} />
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(openId)} onOpenChange={(open) => { if (!open) setOpenId(null); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
          {openId && <OrderView id={openId} canUpdate={canUpdate} canApprove={canApprove} canReceive={canCreate} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Creation, or replacement of the content of a draft (`order` given).
function OrderForm({ order, onDone }: { order?: OrderDetail; onDone: () => void }) {
  const t = useTranslations("logistics.orders");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const { suppliers } = useStockReferences();
  const [supplierId, setSupplierId] = useState(order?.supplier.id ?? "");
  const [expectedAt, setExpectedAt] = useState(order?.expectedAt?.slice(0, 10) ?? "");
  const [notes, setNotes] = useState(order?.notes ?? "");
  const prices = useSupplierPrices(supplierId);
  const [lines, setLines] = useState<LineDraft[]>(
    order ? order.lines.map((l) => ({ ...emptyLine(), itemId: l.itemId, packagingId: l.packagingId ?? "", quantity: String(l.quantity), price: String(l.unitPrice) })) : [emptyLine()]
  );
  // Fills the form with the supplier's articles that ran low: only a suggestion, edited before saving.
  const propose = useMutation({
    mutationFn: () => apiFetch<{ data: Proposal[] }>(`/api/v1/logistics/reorder?supplierId=${supplierId}`),
    onSuccess: ({ data }) => {
      const kept = lines.filter((l) => l.itemId !== "" && !data.some((p) => p.itemId === l.itemId));
      if (data.length === 0) return toast.info(t("reorder_none"));
      setLines([...kept, ...data.map((p) => ({ ...emptyLine(), itemId: p.itemId, quantity: String(p.quantity), price: String(prices(p.itemId, "") ?? "") }))]);
      toast.success(t("reorder_added", { count: data.length }));
    },
    onError: (error) => toast.error(message(error)),
  });
  const save = useMutation({
    mutationFn: () =>
      apiFetch(order ? `/api/v1/logistics/purchase-orders/${order.id}` : "/api/v1/logistics/purchase-orders", {
        method: order ? "PATCH" : "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({
          supplierId,
          expectedAt: expectedAt || null,
          notes: notes || null,
          lines: lines.map((l) => ({ itemId: l.itemId, packagingId: l.packagingId || null, quantity: Number(l.quantity), unitPrice: l.price === "" ? undefined : Number(l.price) })),
        }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ORDERS_KEY });
      onDone();
    },
    onError: (error) => toast.error(message(error)),
  });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <DialogHeader><DialogTitle>{order ? t("edit") : t("new")}</DialogTitle></DialogHeader>
      <select aria-label={t("supplier")} className={selectClass} value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required>
        <option value="">{t("supplier")}</option>
        {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <Input aria-label={t("expected")} type="date" value={expectedAt} onChange={(e) => setExpectedAt(e.target.value)} />
      <Input aria-label={t("notes")} placeholder={t("notes")} value={notes} onChange={(e) => setNotes(e.target.value)} />
      {!order && supplierId && (
        <Button type="button" variant="outline" size="sm" className="h-8 w-full text-xs" disabled={propose.isPending} onClick={() => propose.mutate()}>{t("reorder_button")}</Button>
      )}
      <ArticleLines mode="order" lines={lines} onChange={setLines} suggest={prices} scan />
      <Button type="submit" className="w-full" disabled={save.isPending}>{t("create_draft")}</Button>
    </form>
  );
}

function OrderView({ id, canUpdate, canApprove, canReceive }: { id: string; canUpdate: boolean; canApprove: boolean; canReceive: boolean }) {
  const t = useTranslations("logistics.orders");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [editing, setEditing] = useState(false);
  const facility = useFacility();
  const [receiving, setReceiving] = useState<Record<string, { quantity: string; lotNumber: string; expiryDate: string }>>({});
  const key = [...ORDERS_KEY, id];
  const query = useQuery({ queryKey: key, queryFn: () => apiFetch<{ data: OrderDetail }>(`/api/v1/logistics/purchase-orders/${id}`) });
  const order = query.data?.data;
  const ts = useTranslations("logistics.scan");
  // A scan counts one more on the matching order line, lot and expiry taken from a GS1 code.
  // Scans arrive faster than renders: each one starts from what the previous one entered.
  const latest = useRef({ order, receiving });
  useEffect(() => { latest.current = { order, receiving }; }, [order, receiving]);
  const scanner = useScanHandler({
    onMatch: (match, data) => {
      const { order: current, receiving: entries } = latest.current;
      if (!current) return;
      const entered = Object.fromEntries(Object.entries(entries).map(([lineId, e]) => [lineId, Number(e.quantity) || 0]));
      const target = receiptTarget(current.lines, { itemId: match.item.id, packagingId: match.packaging?.id ?? null, unitsPerPackage: match.packaging?.unitsPerPackage ?? null }, entered);
      if (!target) return void toast.warning(ts("no_order_line", { name: match.item.name }));
      const entry = entries[target.lineId] ?? { quantity: "", lotNumber: "", expiryDate: "" };
      if (data.lot && entry.lotNumber && entry.lotNumber !== data.lot) return void toast.warning(ts("other_lot", { lot: entry.lotNumber }));
      const next = { ...entries, [target.lineId]: { quantity: String((Number(entry.quantity) || 0) + target.increment), lotNumber: entry.lotNumber || data.lot || "", expiryDate: entry.expiryDate || data.expiry || "" } };
      latest.current = { order: current, receiving: next };
      setReceiving(next);
    },
  });

  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) =>
      apiFetch(`/api/v1/logistics/purchase-orders/${id}/${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body ?? {}) }),
    onSuccess: async () => {
      setReason("");
      setReceiving({});
      await queryClient.invalidateQueries({ queryKey: ORDERS_KEY });
      await queryClient.invalidateQueries({ queryKey: ["logistics", "articles"] });
    },
    onError: (error) => toast.error(message(error)),
  });

  if (!order) return <QueryState isLoading={query.isLoading} error={query.error} isEmpty={false} emptyLabel="" />;
  if (editing) return <OrderForm order={order} onDone={() => setEditing(false)} />;
  const print = () => {
    const total = order.lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
    const ok = printDocument({
      title: t("print.title"),
      number: order.number,
      facility,
      meta: [
        [t("print.date"), new Date(order.createdAt).toLocaleDateString()],
        [t("supplier"), order.supplier.name],
        ...(order.expectedAt ? ([[t("expected"), new Date(order.expectedAt).toLocaleDateString()]] as [string, string][]) : []),
      ],
      columns: [{ label: t("print.article") }, { label: t("print.packaging") }, { label: t("print.quantity"), align: "right" }, { label: t("print.unit_price"), align: "right" }, { label: t("print.line_total"), align: "right" }],
      rows: order.lines.map((l) => [l.item.name, l.packaging ? `${l.packaging.name} (${l.unitsPerPackage})` : "", String(l.quantity), money(l.unitPrice), money(l.quantity * l.unitPrice)]),
      totals: [[t("print.total"), money(total)]],
      notes: order.notes ? { label: t("notes"), text: order.notes } : null,
      signatures: [t("print.prepared_by"), t("print.approved_by")],
    });
    if (!ok) toast.error(t("print.blocked"));
  };
  const canReceiveNow = canReceive && (order.status === "approved" || order.status === "partially_received");
  const deliveries = order.lines.flatMap((line) => {
    const entry = receiving[line.id];
    return entry && entry.quantity !== "" ? [{ orderLineId: line.id, quantity: Number(entry.quantity), lotNumber: entry.lotNumber, expiryDate: entry.expiryDate || null }] : [];
  });
  return (
    <div className="space-y-3">
      <DialogHeader><DialogTitle>{order.number} · {order.supplier.name}</DialogTitle></DialogHeader>
      <p className="text-xs text-slate-500">{t(`status.${order.status}`)}{order.closeReason ? ` · ${order.closeReason}` : ""}</p>
      {canReceiveNow && <ScanField onScan={scanner.handle} />}
      {scanner.dialog}
      {order.lines.map((line) => {
        const remaining = Math.max(0, line.orderedUnits - line.receivedUnits);
        const entry = receiving[line.id] ?? { quantity: "", lotNumber: "", expiryDate: "" };
        const patch = (change: Partial<typeof entry>) => setReceiving({ ...receiving, [line.id]: { ...entry, ...change } });
        return (
          <div key={line.id} className="space-y-1.5 rounded-lg border border-slate-200 p-2 text-xs">
            <p className="font-medium text-slate-900">{line.item.name}{line.packaging ? ` · ${line.packaging.name}` : ""}</p>
            <p className="text-slate-500">{t("line_summary", { quantity: line.quantity, price: money(line.unitPrice), received: line.receivedUnits, ordered: line.orderedUnits })}</p>
            {canReceiveNow && remaining > 0 && (
              <div className="grid grid-cols-3 gap-2">
                <Input aria-label={t("received_now")} placeholder={t("received_now")} inputMode="numeric" value={entry.quantity} onChange={(e) => patch({ quantity: e.target.value })} />
                <Input aria-label={t("lot")} placeholder={t("lot")} value={entry.lotNumber} onChange={(e) => patch({ lotNumber: e.target.value })} />
                <Input aria-label={t("expiry")} type="date" value={entry.expiryDate} onChange={(e) => patch({ expiryDate: e.target.value })} />
              </div>
            )}
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={print}><Printer className="mr-1.5 h-3.5 w-3.5" />{t("print.action")}</Button>
        {order.status === "draft" && canUpdate && <Button size="sm" variant="outline" onClick={() => setEditing(true)}>{t("edit_draft")}</Button>}
        {order.status === "draft" && canApprove && <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ path: "approve" })}>{t("approve")}</Button>}
        {canReceiveNow && deliveries.length > 0 && <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ path: "receipts", body: { lines: deliveries } })}>{t("receive")}</Button>}
      </div>
      {canUpdate && (order.status === "draft" || order.status === "approved" || order.status === "partially_received") && (
        <div className="flex gap-2">
          <Input aria-label={t("reason")} placeholder={t("reason")} value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button size="sm" variant="outline" disabled={act.isPending || !reason.trim()} onClick={() => act.mutate({ path: order.status === "partially_received" ? "close" : "cancel", body: { reason } })}>
            {order.status === "partially_received" ? t("close") : t("cancel")}
          </Button>
        </div>
      )}
    </div>
  );
}
