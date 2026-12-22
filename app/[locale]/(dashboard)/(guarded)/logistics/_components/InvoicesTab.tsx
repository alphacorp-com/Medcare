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
import { JSON_HEADERS } from "./depots";
import { money, today } from "./money";
import { QueryState, useLogisticsError } from "./query-state";

type Status = "recorded" | "validated" | "partially_paid" | "paid" | "cancelled";
type Discrepancy = "unmatched" | "quantity_over" | "price_differs";
type Row = { id: string; number: string; status: Status; supplierRef: string; invoiceDate: string; dueDate: string | null; total: number; outstanding: number; hasDiscrepancy: boolean; supplier: { name: string } };
type Detail = Row & {
  subtotal: number;
  taxAmount: number;
  paidAmount: number;
  notes: string | null;
  matchReason: string | null;
  cancelReason: string | null;
  lines: { id: string; quantity: number; unitPrice: number; discrepancies: Discrepancy[]; item: { name: string }; packaging: { name: string } | null }[];
  payments: { id: string; number: string; amount: number; paidAt: string; method: string; reference: string | null }[];
};
type OrderOption = { id: string; number: string; status: string };
type Billable = { orderLineId: string; item: string; packaging: string | null; unitPrice: number; receivedQuantity: number; invoicedQuantity: number; billable: number };

export const INVOICES_KEY = ["logistics", "invoices"];
const STATUSES: Status[] = ["recorded", "validated", "partially_paid", "paid", "cancelled"];
const INVOICEABLE = ["approved", "partially_received", "received", "closed"];
const METHODS = ["cash", "bank_transfer", "cheque", "mobile_money"] as const;
const selectClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs";

export function InvoicesTab({ canCreate, canUpdate, canApprove }: { canCreate: boolean; canUpdate: boolean; canApprove: boolean }) {
  const t = useTranslations("logistics.invoices");
  const [status, setStatus] = useState<Status | "">("");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const query = useQuery({ queryKey: [...INVOICES_KEY, status], queryFn: () => apiFetch<{ data: Row[] }>(`/api/v1/logistics/invoices${status ? `?status=${status}` : ""}`) });
  const invoices = query.data?.data ?? [];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {canCreate && <Button size="sm" className="h-8 text-xs" onClick={() => setCreating(true)}>{t("new")}</Button>}
        <select aria-label={t("filter_all")} className={`${selectClass} w-auto`} value={status} onChange={(e) => setStatus(e.target.value as Status | "")}>
          <option value="">{t("filter_all")}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
        </select>
      </div>
      <QueryState isLoading={query.isLoading} error={query.error} isEmpty={invoices.length === 0} emptyLabel={t("empty")} />
      {invoices.map((invoice) => (
        <button key={invoice.id} type="button" className="block w-full rounded-lg border border-slate-200 bg-white p-3 text-left hover:border-blue-300" onClick={() => setOpenId(invoice.id)}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900">{invoice.number} · {invoice.supplier.name} · {invoice.supplierRef}</p>
            <span className="text-sm font-medium">{money(invoice.total)}</span>
          </div>
          <p className="text-xs text-slate-500">
            {t(`status.${invoice.status}`)}{invoice.hasDiscrepancy ? ` · ${t("has_discrepancy")}` : ""}{invoice.dueDate ? ` · ${t("due", { date: new Date(invoice.dueDate).toLocaleDateString() })}` : ""}
            {invoice.status === "validated" || invoice.status === "partially_paid" ? ` · ${t("balance", { paid: money(invoice.total - invoice.outstanding), left: money(invoice.outstanding) })}` : ""}
          </p>
        </button>
      ))}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"><InvoiceForm onDone={() => setCreating(false)} /></DialogContent>
      </Dialog>
      <Dialog open={openId !== null} onOpenChange={(open) => !open && setOpenId(null)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
          {openId && <InvoiceView id={openId} canUpdate={canUpdate} canApprove={canApprove} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function InvoiceForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations("logistics.invoices");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const { suppliers } = useStockReferences();
  const [supplierId, setSupplierId] = useState("");
  const [orderId, setOrderId] = useState("");
  const [supplierRef, setSupplierRef] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(today());
  const [dueDate, setDueDate] = useState("");
  const [tax, setTax] = useState("");
  const [total, setTotal] = useState("");
  const [notes, setNotes] = useState("");
  // Quantity and price typed for an order line; a line not touched keeps what the order allows.
  const [typed, setTyped] = useState<Record<string, { quantity?: string; price?: string }>>({});
  const [manual, setManual] = useState<LineDraft[]>([emptyLine()]);

  const orders = useQuery({
    queryKey: ["logistics", "orders", "for-invoice", supplierId],
    queryFn: () => apiFetch<{ data: OrderOption[] }>(`/api/v1/logistics/purchase-orders?supplierId=${supplierId}`),
    enabled: Boolean(supplierId),
  });
  const orderOptions = (orders.data?.data ?? []).filter((o) => INVOICEABLE.includes(o.status));
  const billable = useQuery({
    queryKey: ["logistics", "invoice-order-lines", orderId],
    queryFn: () => apiFetch<{ data: Billable[] }>(`/api/v1/logistics/invoices/order-lines?orderId=${orderId}`),
    enabled: Boolean(orderId),
    gcTime: 0,
  });
  const orderLines = billable.data?.data ?? [];
  const valueOf = (line: Billable) => ({ quantity: typed[line.orderLineId]?.quantity ?? String(line.billable), price: typed[line.orderLineId]?.price ?? String(line.unitPrice) });

  const body = orderId
    ? orderLines.flatMap((l) => {
        const v = valueOf(l);
        return Number(v.quantity) > 0 ? [{ orderLineId: l.orderLineId, quantity: Number(v.quantity), unitPrice: Number(v.price) }] : [];
      })
    : manual.map((l) => ({ itemId: l.itemId, packagingId: l.packagingId || null, quantity: Number(l.quantity), unitPrice: Number(l.price) }));
  const subtotal = Math.round(body.reduce((sum, l) => sum + (l.quantity || 0) * (l.unitPrice || 0), 0) * 100) / 100;
  const expectedTotal = Math.round((subtotal + (Number(tax) || 0)) * 100) / 100;

  const save = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/logistics/invoices", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ supplierId, orderId: orderId || null, supplierRef, invoiceDate, dueDate: dueDate || null, taxAmount: tax === "" ? 0 : Number(tax), total: Number(total), notes: notes || null, lines: body }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: INVOICES_KEY });
      onDone();
    },
    onError: (error) => toast.error(message(error)),
  });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <DialogHeader><DialogTitle>{t("new")}</DialogTitle></DialogHeader>
      <select aria-label={t("supplier")} className={selectClass} value={supplierId} onChange={(e) => { setSupplierId(e.target.value); setOrderId(""); setTyped({}); }} required>
        <option value="">{t("supplier")}</option>
        {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      {supplierId && (
        <select aria-label={t("order")} className={selectClass} value={orderId} onChange={(e) => { setOrderId(e.target.value); setTyped({}); }}>
          <option value="">{t("order_none")}</option>
          {orderOptions.map((o) => <option key={o.id} value={o.id}>{o.number}</option>)}
        </select>
      )}
      <Input aria-label={t("supplier_ref")} placeholder={t("supplier_ref")} value={supplierRef} onChange={(e) => setSupplierRef(e.target.value)} required />
      <div className="grid grid-cols-2 gap-2">
        <Input aria-label={t("invoice_date")} type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} required />
        <Input aria-label={t("due_date")} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
      </div>
      {orderId ? (
        <div className="space-y-2">
          {orderLines.map((line) => {
            const v = valueOf(line);
            return (
              <div key={line.orderLineId} className="space-y-1.5 rounded-lg border border-slate-200 p-2 text-xs">
                <p className="font-medium text-slate-900">{line.item}{line.packaging ? ` · ${line.packaging}` : ""}</p>
                <p className="text-slate-500">{t("billable", { billable: line.billable, received: line.receivedQuantity, invoiced: line.invoicedQuantity })}</p>
                <div className="grid grid-cols-2 gap-2">
                  <Input aria-label={`${t("quantity")} ${line.item}`} inputMode="numeric" value={v.quantity} onChange={(e) => setTyped({ ...typed, [line.orderLineId]: { ...typed[line.orderLineId], quantity: e.target.value } })} />
                  <Input aria-label={`${t("unit_price")} ${line.item}`} inputMode="decimal" value={v.price} onChange={(e) => setTyped({ ...typed, [line.orderLineId]: { ...typed[line.orderLineId], price: e.target.value } })} />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <ArticleLines mode="order" lines={manual} onChange={setManual} />
      )}
      <div className="grid grid-cols-2 gap-2">
        <Input aria-label={t("tax")} placeholder={t("tax")} inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} />
        <Input aria-label={t("total")} placeholder={t("total")} inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} required />
      </div>
      <p className="text-xs text-slate-500">{t("computed", { subtotal: money(subtotal), tax: money(Number(tax) || 0), total: money(expectedTotal) })}</p>
      <Input aria-label={t("notes")} placeholder={t("notes")} value={notes} onChange={(e) => setNotes(e.target.value)} />
      <Button type="submit" className="w-full" disabled={save.isPending}>{t("save")}</Button>
    </form>
  );
}

function InvoiceView({ id, canUpdate, canApprove }: { id: string; canUpdate: boolean; canApprove: boolean }) {
  const t = useTranslations("logistics.invoices");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [payment, setPayment] = useState({ amount: "", method: "bank_transfer", paidAt: today(), reference: "" });
  const query = useQuery({ queryKey: [...INVOICES_KEY, id], queryFn: () => apiFetch<{ data: Detail }>(`/api/v1/logistics/invoices/${id}`) });
  const invoice = query.data?.data;

  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) => apiFetch(`/api/v1/logistics/invoices/${id}/${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) }),
    onSuccess: async () => {
      setReason("");
      setCancelReason("");
      setPayment({ amount: "", method: "bank_transfer", paidAt: today(), reference: "" });
      await queryClient.invalidateQueries({ queryKey: INVOICES_KEY });
      await queryClient.invalidateQueries({ queryKey: ["logistics", "payables"] });
    },
    onError: (error) => toast.error(message(error)),
  });

  if (!invoice) return <QueryState isLoading={query.isLoading} error={query.error} isEmpty={false} emptyLabel="" />;
  const flagged = invoice.lines.some((l) => l.discrepancies.length > 0);
  const payable = invoice.status === "validated" || invoice.status === "partially_paid";
  return (
    <div className="space-y-3">
      <DialogHeader><DialogTitle>{invoice.number} · {invoice.supplier.name} · {invoice.supplierRef}</DialogTitle></DialogHeader>
      <p className="text-xs text-slate-500">{t(`status.${invoice.status}`)} · {t("totals", { subtotal: money(invoice.subtotal), tax: money(invoice.taxAmount), total: money(invoice.total) })}</p>
      {payable && <p className="text-xs font-medium text-slate-700">{t("balance", { paid: money(invoice.paidAmount), left: money(invoice.outstanding) })}</p>}
      {invoice.matchReason && <p className="text-xs text-amber-700">{t("match_reason")} : {invoice.matchReason}</p>}
      {invoice.cancelReason && <p className="text-xs text-slate-500">{invoice.cancelReason}</p>}
      {invoice.lines.map((line) => (
        <div key={line.id} className="rounded-lg border border-slate-200 p-2 text-xs">
          <p className="font-medium text-slate-900">{line.item.name}{line.packaging ? ` · ${line.packaging.name}` : ""}</p>
          <p className="text-slate-500">{line.quantity} × {money(line.unitPrice)} = {money(line.quantity * line.unitPrice)}</p>
          {line.discrepancies.map((d) => <p key={d} className="text-amber-700">{t(`discrepancy.${d}`)}</p>)}
        </div>
      ))}
      {invoice.payments.length > 0 && (
        <div className="space-y-1 text-xs">
          <p className="font-medium text-slate-900">{t("payments")}</p>
          {invoice.payments.map((p) => <p key={p.id} className="text-slate-600">{p.number} · {new Date(p.paidAt).toLocaleDateString()} · {t(`methods.${p.method}`)} · {money(p.amount)}{p.reference ? ` · ${p.reference}` : ""}</p>)}
        </div>
      )}
      {invoice.status === "recorded" && canApprove && (
        <div className="space-y-2">
          {flagged && <p className="text-xs text-amber-700">{t("reason_help")}</p>}
          <div className="flex gap-2">
            {flagged && <Input aria-label={t("reason")} placeholder={t("reason")} value={reason} onChange={(e) => setReason(e.target.value)} />}
            <Button size="sm" disabled={act.isPending || (flagged && !reason.trim())} onClick={() => act.mutate({ path: "validate", body: { reason: reason || null } })}>{t("validate")}</Button>
          </div>
        </div>
      )}
      {payable && canApprove && (
        <form className="space-y-2 rounded-lg border border-slate-200 p-2" onSubmit={(e) => { e.preventDefault(); act.mutate({ path: "payments", body: { amount: Number(payment.amount), method: payment.method, paidAt: payment.paidAt, reference: payment.reference || null } }); }}>
          <div className="grid grid-cols-2 gap-2">
            <Input aria-label={t("amount")} placeholder={t("amount")} inputMode="decimal" value={payment.amount} onChange={(e) => setPayment({ ...payment, amount: e.target.value })} required />
            <select aria-label={t("method")} className={selectClass} value={payment.method} onChange={(e) => setPayment({ ...payment, method: e.target.value })}>
              {METHODS.map((m) => <option key={m} value={m}>{t(`methods.${m}`)}</option>)}
            </select>
            <Input aria-label={t("paid_at")} type="date" value={payment.paidAt} onChange={(e) => setPayment({ ...payment, paidAt: e.target.value })} />
            <Input aria-label={t("reference")} placeholder={t("reference")} value={payment.reference} onChange={(e) => setPayment({ ...payment, reference: e.target.value })} />
          </div>
          <Button type="submit" size="sm" disabled={act.isPending}>{t("pay")}</Button>
        </form>
      )}
      {canUpdate && (invoice.status === "recorded" || (invoice.status === "validated" && invoice.paidAmount === 0)) && (
        <div className="flex gap-2">
          <Input aria-label={`${t("cancel")} : ${t("reason")}`} placeholder={t("reason")} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
          <Button size="sm" variant="outline" disabled={act.isPending || !cancelReason.trim()} onClick={() => act.mutate({ path: "cancel", body: { reason: cancelReason } })}>{t("cancel")}</Button>
        </div>
      )}
    </div>
  );
}
