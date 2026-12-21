"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import { ArticleLines, emptyLine, type LineDraft } from "./ArticleLines";
import { useStockReferences } from "./ArticleForm";
import { ORDERS_KEY } from "./OrdersTab";
import { printDocument, useFacility } from "./print";
import { QueryState, useLogisticsError } from "./query-state";

type Line = { id: string; itemId: string; packagingId: string | null; quantity: number; item: { name: string }; packaging: { name: string } | null };
type RequestRow = { id: string; number: string; status: "open" | "closed"; createdAt: string; lineCount: number; supplierCount: number; quoteCount: number };
type Quote = { id: string; number: string; status: "received" | "accepted" | "rejected"; reference: string | null; validUntil: string | null; notes: string | null; supplier: { id: string; name: string }; request: { number: string } | null; lines: (Line & { unitPrice: number })[] };
type QuoteRow = { id: string; number: string; status: Quote["status"]; total: number; supplier: { name: string }; request: { number: string } | null };
type RequestDetail = RequestRow & { notes: string | null; lines: Line[]; suppliers: { supplier: { id: string; name: string } }[]; quotes: Quote[] };

const REQUESTS_KEY = ["logistics", "price-requests"];
const QUOTES_KEY = ["logistics", "quotes"];
const JSON_HEADERS = { "Content-Type": "application/json" };
const selectClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs";
const money = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 2 });
const post = (url: string, body?: unknown) => apiFetch(url, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body ?? {}) });

export function QuotesTab({ canCreate, canUpdate }: { canCreate: boolean; canUpdate: boolean }) {
  const t = useTranslations("logistics.quotes");
  const [dialog, setDialog] = useState<{ kind: "new-request" } | { kind: "request"; id: string } | { kind: "new-quote"; requestId?: string; lines?: LineDraft[]; supplierId?: string } | { kind: "quote"; id: string } | null>(null);
  const requests = useQuery({ queryKey: REQUESTS_KEY, queryFn: () => apiFetch<{ data: RequestRow[] }>("/api/v1/logistics/price-requests") });
  const quotes = useQuery({ queryKey: QUOTES_KEY, queryFn: () => apiFetch<{ data: QuoteRow[] }>("/api/v1/logistics/quotes") });
  return (
    <div className="space-y-4">
      {canCreate && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" className="h-8 text-xs" onClick={() => setDialog({ kind: "new-request" })}>{t("new_request")}</Button>
          <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setDialog({ kind: "new-quote" })}>{t("new_quote")}</Button>
        </div>
      )}
      <section className="space-y-2">
        <h3 className="text-xs font-semibold uppercase text-slate-500">{t("requests_title")}</h3>
        <QueryState isLoading={requests.isLoading} error={requests.error} isEmpty={(requests.data?.data ?? []).length === 0} emptyLabel={t("requests_empty")} />
        {(requests.data?.data ?? []).map((request) => (
          <button key={request.id} type="button" onClick={() => setDialog({ kind: "request", id: request.id })} className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white p-3 text-left hover:bg-slate-50">
            <span>
              <span className="block text-sm font-semibold text-slate-900">{request.number}</span>
              <span className="block text-xs text-slate-500">{t("request_summary", { lines: request.lineCount, suppliers: request.supplierCount, quotes: request.quoteCount })}</span>
            </span>
            <span className="text-xs text-slate-500">{t(`request_status.${request.status}`)}</span>
          </button>
        ))}
      </section>
      <section className="space-y-2">
        <h3 className="text-xs font-semibold uppercase text-slate-500">{t("quotes_title")}</h3>
        <QueryState isLoading={quotes.isLoading} error={quotes.error} isEmpty={(quotes.data?.data ?? []).length === 0} emptyLabel={t("quotes_empty")} />
        {(quotes.data?.data ?? []).map((quote) => (
          <button key={quote.id} type="button" onClick={() => setDialog({ kind: "quote", id: quote.id })} className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white p-3 text-left hover:bg-slate-50">
            <span>
              <span className="block text-sm font-semibold text-slate-900">{quote.number} · {quote.supplier.name}</span>
              <span className="block text-xs text-slate-500">{quote.request?.number ?? t("without_request")}</span>
            </span>
            <span className="text-right">
              <span className="block text-sm font-medium">{money(quote.total)}</span>
              <span className="block text-xs text-slate-500">{t(`quote_status.${quote.status}`)}</span>
            </span>
          </button>
        ))}
      </section>
      <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open) setDialog(null); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
          {dialog?.kind === "new-request" && <RequestForm onDone={() => setDialog(null)} />}
          {dialog?.kind === "request" && <RequestView id={dialog.id} canCreate={canCreate} canUpdate={canUpdate} onQuote={(requestId, lines) => setDialog({ kind: "new-quote", requestId, lines })} />}
          {dialog?.kind === "new-quote" && <QuoteForm requestId={dialog.requestId} initialLines={dialog.lines} onDone={() => setDialog(null)} />}
          {dialog?.kind === "quote" && <QuoteView id={dialog.id} canCreate={canCreate} canUpdate={canUpdate} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RequestForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations("logistics.quotes");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const { suppliers } = useStockReferences();
  const [chosen, setChosen] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([emptyLine()]);
  const save = useMutation({
    mutationFn: () => post("/api/v1/logistics/price-requests", { supplierIds: chosen, notes: notes || null, lines: lines.map((l) => ({ itemId: l.itemId, packagingId: l.packagingId || null, quantity: Number(l.quantity) })) }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: REQUESTS_KEY }); onDone(); },
    onError: (error) => toast.error(message(error)),
  });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <DialogHeader><DialogTitle>{t("new_request")}</DialogTitle></DialogHeader>
      <fieldset className="space-y-1">
        <legend className="text-xs font-medium text-slate-600">{t("suppliers_consulted")}</legend>
        {suppliers.map((s) => (
          <label key={s.id} className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={chosen.includes(s.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, s.id] : chosen.filter((id) => id !== s.id))} />
            {s.name}
          </label>
        ))}
      </fieldset>
      <Input aria-label={t("notes")} placeholder={t("notes")} value={notes} onChange={(e) => setNotes(e.target.value)} />
      <ArticleLines mode="request" lines={lines} onChange={setLines} />
      <Button type="submit" className="w-full" disabled={save.isPending || chosen.length === 0}>{t("create_request")}</Button>
    </form>
  );
}

function RequestView({ id, canCreate, canUpdate, onQuote }: { id: string; canCreate: boolean; canUpdate: boolean; onQuote: (requestId: string, lines: LineDraft[]) => void }) {
  const t = useTranslations("logistics.quotes");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const facility = useFacility();
  const query = useQuery({ queryKey: [...REQUESTS_KEY, id], queryFn: () => apiFetch<{ data: RequestDetail }>(`/api/v1/logistics/price-requests/${id}`) });
  const close = useMutation({
    mutationFn: () => post(`/api/v1/logistics/price-requests/${id}/close`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: REQUESTS_KEY }),
    onError: (error) => toast.error(message(error)),
  });
  const request = query.data?.data;
  if (!request) return <QueryState isLoading={query.isLoading} error={query.error} isEmpty={false} emptyLabel="" />;
  const label = (l: Line) => `${l.item.name}${l.packaging ? ` · ${l.packaging.name}` : ""}`;
  const priceOf = (quote: Quote, line: Line) => quote.lines.find((q) => q.itemId === line.itemId && q.packagingId === line.packagingId)?.unitPrice;
  const usable = request.quotes.filter((q) => q.status !== "rejected");
  const print = () => {
    const ok = printDocument({
      title: t("print_request_title"),
      number: request.number,
      facility,
      meta: [[t("suppliers_consulted"), request.suppliers.map((s) => s.supplier.name).join(", ")]],
      columns: [{ label: t("article") }, { label: t("quantity"), align: "right" }, { label: t("offered_price"), align: "right" }],
      rows: request.lines.map((l) => [label(l), String(l.quantity), ""]),
      notes: request.notes ? { label: t("notes"), text: request.notes } : null,
      signatures: [t("prepared_by")],
    });
    if (!ok) toast.error(t("print_blocked"));
  };
  return (
    <div className="space-y-3">
      <DialogHeader><DialogTitle>{request.number} · {t(`request_status.${request.status}`)}</DialogTitle></DialogHeader>
      <p className="text-xs text-slate-500">{t("suppliers_consulted")} : {request.suppliers.map((s) => s.supplier.name).join(", ")}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-left text-slate-500">
              <th className="py-1 pr-2">{t("article")}</th>
              <th className="py-1 pr-2 text-right">{t("quantity")}</th>
              {usable.map((q) => <th key={q.id} className="py-1 pr-2 text-right">{q.supplier.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {request.lines.map((line) => {
              const offered = usable.map((q) => priceOf(q, line));
              const best = Math.min(...offered.filter((p): p is number => p !== undefined));
              return (
                <tr key={line.id} className="border-b">
                  <td className="py-1 pr-2">{label(line)}</td>
                  <td className="py-1 pr-2 text-right">{line.quantity}</td>
                  {offered.map((price, i) => (
                    <td key={usable[i].id} className={`py-1 pr-2 text-right ${price === best ? "font-semibold text-green-700" : ""}`}>{price === undefined ? "—" : money(price)}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">{usable.length === 0 ? t("no_quotes_yet") : t("best_price_hint")}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={print}><Printer className="mr-1.5 h-3.5 w-3.5" />{t("print")}</Button>
        {canCreate && request.status === "open" && (
          <Button size="sm" onClick={() => onQuote(request.id, request.lines.map((l) => ({ ...emptyLine(), itemId: l.itemId, packagingId: l.packagingId ?? "", quantity: String(l.quantity) })))}>{t("record_quote")}</Button>
        )}
        {canUpdate && request.status === "open" && <Button size="sm" variant="outline" disabled={close.isPending} onClick={() => close.mutate()}>{t("close_request")}</Button>}
      </div>
    </div>
  );
}

function QuoteForm({ requestId, initialLines, onDone }: { requestId?: string; initialLines?: LineDraft[]; onDone: () => void }) {
  const t = useTranslations("logistics.quotes");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const { suppliers } = useStockReferences();
  const [supplierId, setSupplierId] = useState("");
  const [reference, setReference] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [lines, setLines] = useState<LineDraft[]>(initialLines ?? [emptyLine()]);
  const save = useMutation({
    mutationFn: () =>
      post("/api/v1/logistics/quotes", {
        supplierId,
        requestId: requestId ?? null,
        reference: reference || null,
        validUntil: validUntil || null,
        lines: lines.map((l) => ({ itemId: l.itemId, packagingId: l.packagingId || null, quantity: Number(l.quantity), unitPrice: l.price === "" ? undefined : Number(l.price) })),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: QUOTES_KEY });
      await queryClient.invalidateQueries({ queryKey: REQUESTS_KEY });
      onDone();
    },
    onError: (error) => toast.error(message(error)),
  });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <DialogHeader><DialogTitle>{t("new_quote")}</DialogTitle></DialogHeader>
      <select aria-label={t("supplier")} className={selectClass} value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required>
        <option value="">{t("supplier")}</option>
        {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <Input aria-label={t("supplier_reference")} placeholder={t("supplier_reference")} value={reference} onChange={(e) => setReference(e.target.value)} />
      <Input aria-label={t("valid_until")} type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
      <ArticleLines mode="order" lines={lines} onChange={setLines} />
      <Button type="submit" className="w-full" disabled={save.isPending}>{t("save_quote")}</Button>
    </form>
  );
}

function QuoteView({ id, canCreate, canUpdate }: { id: string; canCreate: boolean; canUpdate: boolean }) {
  const t = useTranslations("logistics.quotes");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: [...QUOTES_KEY, id], queryFn: () => apiFetch<{ data: Quote & { orders: { number: string }[] } }>(`/api/v1/logistics/quotes/${id}`) });
  const act = useMutation({
    mutationFn: (action: "accept" | "reject") => post(`/api/v1/logistics/quotes/${id}/${action}`),
    onSuccess: async (_data, action) => {
      await queryClient.invalidateQueries({ queryKey: QUOTES_KEY });
      await queryClient.invalidateQueries({ queryKey: ORDERS_KEY });
      await queryClient.invalidateQueries({ queryKey: ["logistics", "supplier-prices"] });
      if (action === "accept") toast.success(t("order_created"));
    },
    onError: (error) => toast.error(message(error)),
  });
  const quote = query.data?.data;
  if (!quote) return <QueryState isLoading={query.isLoading} error={query.error} isEmpty={false} emptyLabel="" />;
  return (
    <div className="space-y-3">
      <DialogHeader><DialogTitle>{quote.number} · {quote.supplier.name}</DialogTitle></DialogHeader>
      <p className="text-xs text-slate-500">
        {t(`quote_status.${quote.status}`)}
        {quote.reference ? ` · ${quote.reference}` : ""}
        {quote.validUntil ? ` · ${t("valid_until")} ${new Date(quote.validUntil).toLocaleDateString()}` : ""}
        {quote.orders.length > 0 ? ` · ${quote.orders.map((o) => o.number).join(", ")}` : ""}
      </p>
      {quote.lines.map((line) => (
        <p key={line.id} className="rounded-lg border border-slate-200 p-2 text-xs">
          {line.item.name}{line.packaging ? ` · ${line.packaging.name}` : ""} — {line.quantity} × {money(line.unitPrice)}
        </p>
      ))}
      {quote.status === "received" && (
        <div className="flex gap-2">
          {canCreate && <Button size="sm" disabled={act.isPending} onClick={() => act.mutate("accept")}>{t("accept")}</Button>}
          {canUpdate && <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate("reject")}>{t("reject")}</Button>}
        </div>
      )}
    </div>
  );
}
