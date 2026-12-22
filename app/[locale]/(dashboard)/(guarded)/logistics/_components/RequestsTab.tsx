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
import { JSON_HEADERS, useDepots } from "./depots";
import { printDocument, useFacility } from "./print";
import { QueryState, useLogisticsError } from "./query-state";

type Status = "submitted" | "approved" | "served" | "rejected" | "cancelled";
type Row = { id: string; number: string; status: Status; createdAt: string; lineCount: number; fromLocation: { name: string }; toLocation: { name: string } };
type Detail = Row & {
  notes: string | null;
  decisionNote: string | null;
  servedAt: string | null;
  toLocation: { name: string; isTracked: boolean };
  lines: { id: string; quantity: number; approvedQuantity: number | null; servedQuantity: number; item: { name: string; unit: string | null } }[];
};

const KEY = ["logistics", "requests"];
const STATUSES: Status[] = ["submitted", "approved", "served", "rejected", "cancelled"];
const selectClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs";

export function RequestsTab({ canCreate, canUpdate, canApprove }: { canCreate: boolean; canUpdate: boolean; canApprove: boolean }) {
  const t = useTranslations("logistics.requests");
  const [status, setStatus] = useState<Status | "">("");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const query = useQuery({ queryKey: [...KEY, status], queryFn: () => apiFetch<{ data: Row[] }>(`/api/v1/logistics/internal-requests${status ? `?status=${status}` : ""}`) });
  const requests = query.data?.data ?? [];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {canCreate && <Button size="sm" className="h-8 text-xs" onClick={() => setCreating(true)}>{t("new")}</Button>}
        <select aria-label={t("filter_all")} className={`${selectClass} w-auto`} value={status} onChange={(e) => setStatus(e.target.value as Status | "")}>
          <option value="">{t("filter_all")}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
        </select>
      </div>
      <QueryState isLoading={query.isLoading} error={query.error} isEmpty={requests.length === 0} emptyLabel={t("empty")} />
      {requests.map((request) => (
        <button key={request.id} type="button" className="block w-full rounded-lg border border-slate-200 bg-white p-3 text-left hover:border-blue-300" onClick={() => setOpenId(request.id)}>
          <p className="text-sm font-semibold text-slate-900">{request.number} · {t(`status.${request.status}`)}</p>
          <p className="text-xs text-slate-500">
            {t("route", { from: request.fromLocation.name, to: request.toLocation.name })} · {new Date(request.createdAt).toLocaleDateString()} · {t("lines_count", { count: request.lineCount })}
          </p>
        </button>
      ))}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"><RequestForm onDone={() => setCreating(false)} /></DialogContent>
      </Dialog>
      <Dialog open={openId !== null} onOpenChange={(open) => !open && setOpenId(null)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
          {openId && <RequestView id={openId} canCreate={canCreate} canUpdate={canUpdate} canApprove={canApprove} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RequestForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations("logistics.requests");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const depots = useDepots().filter((d) => !d.isCentral);
  const [toLocationId, setToLocationId] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([emptyLine()]);
  const save = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/logistics/internal-requests", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ toLocationId, notes: notes || null, lines: lines.map((l) => ({ itemId: l.itemId, quantity: Number(l.quantity) })) }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: KEY });
      onDone();
    },
    onError: (error) => toast.error(message(error)),
  });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <DialogHeader><DialogTitle>{t("new")}</DialogTitle></DialogHeader>
      <p className="text-xs text-slate-500">{t("to_help")}</p>
      <select aria-label={t("to")} className={selectClass} value={toLocationId} onChange={(e) => setToLocationId(e.target.value)} required>
        <option value="">{t("to")}</option>
        {depots.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select>
      <Input aria-label={t("notes")} placeholder={t("notes")} value={notes} onChange={(e) => setNotes(e.target.value)} />
      <ArticleLines mode="request" packagings={false} lines={lines} onChange={setLines} />
      <Button type="submit" className="w-full" disabled={save.isPending}>{t("create")}</Button>
    </form>
  );
}

function RequestView({ id, canCreate, canUpdate, canApprove }: { id: string; canCreate: boolean; canUpdate: boolean; canApprove: boolean }) {
  const t = useTranslations("logistics.requests");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const facility = useFacility();
  const [reason, setReason] = useState("");
  // Quantities typed by the approver or the storekeeper, by line; a line not touched keeps its default.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const key = [...KEY, id];
  const query = useQuery({ queryKey: key, queryFn: () => apiFetch<{ data: Detail }>(`/api/v1/logistics/internal-requests/${id}`) });
  const request = query.data?.data;

  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) => apiFetch(`/api/v1/logistics/internal-requests/${id}/${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) }),
    onSuccess: async () => {
      setReason("");
      setTyped({});
      await queryClient.invalidateQueries({ queryKey: KEY });
      await queryClient.invalidateQueries({ queryKey: ["logistics", "articles"] });
    },
    onError: (error) => toast.error(message(error)),
  });

  if (!request) return <QueryState isLoading={query.isLoading} error={query.error} isEmpty={false} emptyLabel="" />;
  const defaultFor = (line: Detail["lines"][number]) => String(request.status === "submitted" ? line.quantity : (line.approvedQuantity ?? 0));
  const answers = request.lines.map((line) => ({ lineId: line.id, quantity: Number(typed[line.id] ?? defaultFor(line)) }));
  const print = () => {
    const ok = printDocument({
      title: t("print.title"),
      number: request.number,
      facility,
      meta: [
        [t("print.date"), new Date(request.servedAt ?? request.createdAt).toLocaleDateString()],
        [t("print.from"), request.fromLocation.name],
        [t("print.to"), request.toLocation.name],
      ],
      columns: [{ label: t("print.article") }, { label: t("print.asked"), align: "right" }, { label: t("print.approved"), align: "right" }, { label: t("print.served"), align: "right" }],
      rows: request.lines.map((l) => [l.item.name, String(l.quantity), String(l.approvedQuantity ?? ""), String(l.servedQuantity)]),
      notes: request.notes ? { label: t("notes"), text: request.notes } : null,
      signatures: [t("print.issued_by"), t("print.received_by")],
    });
    if (!ok) toast.error(t("print.blocked"));
  };
  const editable = (request.status === "submitted" && canApprove) || (request.status === "approved" && canUpdate);
  return (
    <div className="space-y-3">
      <DialogHeader><DialogTitle>{request.number} · {t("route", { from: request.fromLocation.name, to: request.toLocation.name })}</DialogTitle></DialogHeader>
      <p className="text-xs text-slate-500">{t(`status.${request.status}`)}{request.decisionNote ? ` · ${request.decisionNote}` : ""}</p>
      {!request.toLocation.isTracked && request.status !== "served" && <p className="text-xs text-amber-700">{t("to_help")}</p>}
      {request.notes && <p className="text-xs text-slate-600">{request.notes}</p>}
      {request.lines.map((line) => (
        <div key={line.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2 text-xs">
          <div>
            <p className="font-medium text-slate-900">{line.item.name}</p>
            <p className="text-slate-500">{t("asked")} {line.quantity}{line.approvedQuantity !== null ? ` · ${t("approved")} ${line.approvedQuantity}` : ""}{request.status === "served" ? ` · ${t("served")} ${line.servedQuantity}` : ""}</p>
          </div>
          {editable && (
            <Input
              aria-label={request.status === "submitted" ? t("approved") : t("served")}
              className="h-8 w-20"
              inputMode="numeric"
              value={typed[line.id] ?? defaultFor(line)}
              onChange={(e) => setTyped({ ...typed, [line.id]: e.target.value })}
            />
          )}
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={print}><Printer className="mr-1.5 h-3.5 w-3.5" />{t("print.action")}</Button>
        {request.status === "submitted" && canApprove && <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ path: "approve", body: { lines: answers } })}>{t("approve")}</Button>}
        {request.status === "approved" && canUpdate && <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ path: "serve", body: { lines: answers } })}>{t("serve")}</Button>}
      </div>
      {(request.status === "submitted" || request.status === "approved") && (
        <div className="flex gap-2">
          <Input aria-label={t("reason")} placeholder={t("reason")} value={reason} onChange={(e) => setReason(e.target.value)} />
          {request.status === "submitted" && canApprove && <Button size="sm" variant="outline" disabled={act.isPending || !reason.trim()} onClick={() => act.mutate({ path: "reject", body: { reason } })}>{t("reject")}</Button>}
          {canCreate && <Button size="sm" variant="outline" disabled={act.isPending || !reason.trim()} onClick={() => act.mutate({ path: "cancel", body: { reason } })}>{t("cancel")}</Button>}
        </div>
      )}
    </div>
  );
}
