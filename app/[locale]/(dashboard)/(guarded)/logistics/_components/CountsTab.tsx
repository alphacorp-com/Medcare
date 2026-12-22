"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import { JSON_HEADERS, useDepots } from "./depots";
import { QueryState, useLogisticsError } from "./query-state";

type Status = "open" | "validated" | "cancelled";
type Row = { id: string; number: string; status: Status; createdAt: string; lineCount: number; countedCount: number; location: { name: string } };
type Line = { id: string; lotNumber: string; expiryDate: string | null; expectedQuantity: number; currentQuantity: number; countedQuantity: number | null; item: { name: string } };
type Detail = Row & { notes: string | null; lines: Line[] };

const KEY = ["logistics", "counts"];
const selectClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs";

export function CountsTab({ canCreate, canUpdate, canApprove }: { canCreate: boolean; canUpdate: boolean; canApprove: boolean }) {
  const t = useTranslations("logistics.counts");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const query = useQuery({ queryKey: KEY, queryFn: () => apiFetch<{ data: Row[] }>("/api/v1/logistics/counts") });
  const rows = query.data?.data ?? [];
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">{t("help")}</p>
      {canCreate && <Button size="sm" className="h-8 text-xs" onClick={() => setCreating(true)}>{t("new")}</Button>}
      <QueryState isLoading={query.isLoading} error={query.error} isEmpty={rows.length === 0} emptyLabel={t("empty")} />
      {rows.map((row) => (
        <button key={row.id} type="button" className="block w-full rounded-lg border border-slate-200 bg-white p-3 text-left hover:border-blue-300" onClick={() => setOpenId(row.id)}>
          <p className="text-sm font-semibold text-slate-900">{row.number} · {row.location.name} · {t(`status.${row.status}`)}</p>
          <p className="text-xs text-slate-500">{new Date(row.createdAt).toLocaleDateString()} · {t("progress", { counted: row.countedCount, total: row.lineCount })}</p>
        </button>
      ))}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-md"><OpenForm onDone={(id) => { setCreating(false); setOpenId(id); }} /></DialogContent>
      </Dialog>
      <Dialog open={openId !== null} onOpenChange={(open) => !open && setOpenId(null)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
          {openId && <CountView id={openId} canUpdate={canUpdate} canApprove={canApprove} onClose={() => setOpenId(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function OpenForm({ onDone }: { onDone: (id: string) => void }) {
  const t = useTranslations("logistics.counts");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const depots = useDepots().filter((d) => d.isTracked);
  const [locationId, setLocationId] = useState("");
  const [notes, setNotes] = useState("");
  const open = useMutation({
    mutationFn: () => apiFetch<{ data: { id: string } }>("/api/v1/logistics/counts", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ locationId, notes: notes || null }) }),
    onSuccess: async ({ data }) => {
      await queryClient.invalidateQueries({ queryKey: KEY });
      onDone(data.id);
    },
    onError: (error) => toast.error(message(error)),
  });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); open.mutate(); }}>
      <DialogHeader><DialogTitle>{t("new")}</DialogTitle></DialogHeader>
      <select aria-label={t("depot")} className={selectClass} value={locationId} onChange={(e) => setLocationId(e.target.value)} required>
        <option value="">{t("depot")}</option>
        {depots.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select>
      <Input aria-label={t("notes")} placeholder={t("notes")} value={notes} onChange={(e) => setNotes(e.target.value)} />
      <Button type="submit" className="w-full" disabled={open.isPending}>{t("open")}</Button>
    </form>
  );
}

function CountView({ id, canUpdate, canApprove, onClose }: { id: string; canUpdate: boolean; canApprove: boolean; onClose: () => void }) {
  const t = useTranslations("logistics.counts");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  // Counts typed and not saved yet, by line ("" clears the line).
  const [typed, setTyped] = useState<Record<string, string>>({});
  const key = [...KEY, id];
  const query = useQuery({ queryKey: key, queryFn: () => apiFetch<{ data: Detail }>(`/api/v1/logistics/counts/${id}`) });
  const count = query.data?.data;

  const entries = () => Object.entries(typed).map(([lineId, value]) => ({ lineId, countedQuantity: value.trim() === "" ? null : value.trim() }));
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: KEY }), queryClient.invalidateQueries({ queryKey: ["logistics", "articles"] })]);
  const save = async () => {
    if (Object.keys(typed).length === 0) return;
    await apiFetch(`/api/v1/logistics/counts/${id}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ lines: entries() }) });
    setTyped({});
  };
  const saveCounts = useMutation({ mutationFn: save, onSuccess: refresh, onError: (error) => toast.error(message(error)) });
  // Validating first saves what was typed, so nothing counted is left out.
  const validate = useMutation({
    mutationFn: async () => {
      await save();
      return apiFetch<{ data: { adjustments: number } }>(`/api/v1/logistics/counts/${id}/validate`, { method: "POST" });
    },
    onSuccess: async ({ data }) => {
      toast.success(t("result", { adjustments: data.adjustments }));
      await refresh();
    },
    onError: async (error) => {
      toast.error(message(error));
      await refresh();
    },
  });
  const cancel = useMutation({
    mutationFn: () => apiFetch(`/api/v1/logistics/counts/${id}/cancel`, { method: "POST" }),
    onSuccess: async () => {
      await refresh();
      onClose();
    },
    onError: (error) => toast.error(message(error)),
  });

  if (!count) return <QueryState isLoading={query.isLoading} error={query.error} isEmpty={false} emptyLabel="" />;
  const open = count.status === "open";
  const busy = saveCounts.isPending || validate.isPending || cancel.isPending;
  return (
    <div className="space-y-3">
      <DialogHeader><DialogTitle>{count.number} · {count.location.name}</DialogTitle></DialogHeader>
      <p className="text-xs text-slate-500">{t(`status.${count.status}`)} · {t("progress", { counted: count.lines.filter((l) => l.countedQuantity !== null).length, total: count.lines.length })}{count.notes ? ` · ${count.notes}` : ""}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-1 pr-2">{t("article")}</th><th className="pr-2">{t("lot")}</th><th className="pr-2">{t("expiry")}</th>
              <th className="pr-2 text-right">{t("expected")}</th><th className="pr-2 text-right">{t("current")}</th><th className="text-right">{t("counted")}</th>
            </tr>
          </thead>
          <tbody>
            {count.lines.map((line) => {
              const moved = open && line.currentQuantity !== line.expectedQuantity;
              return (
                <tr key={line.id} className="border-b border-slate-100">
                  <td className="py-1 pr-2 font-medium text-slate-900">{line.item.name}</td>
                  <td className="pr-2">{line.lotNumber}</td>
                  <td className="pr-2">{line.expiryDate ? new Date(line.expiryDate).toLocaleDateString() : ""}</td>
                  <td className="pr-2 text-right">{line.expectedQuantity}</td>
                  <td className={`pr-2 text-right ${moved ? "font-semibold text-amber-700" : ""}`} title={moved ? t("moved") : undefined}>{line.currentQuantity}</td>
                  <td className="text-right">
                    {open && canUpdate ? (
                      <Input aria-label={`${t("counted")} ${line.item.name} ${line.lotNumber}`} className="ml-auto h-7 w-20" inputMode="numeric" value={typed[line.id] ?? (line.countedQuantity === null ? "" : String(line.countedQuantity))} onChange={(e) => setTyped({ ...typed, [line.id]: e.target.value })} />
                    ) : (
                      line.countedQuantity ?? ""
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {open && (
        <div className="flex flex-wrap gap-2">
          {canUpdate && <Button size="sm" variant="outline" disabled={busy || Object.keys(typed).length === 0} onClick={() => saveCounts.mutate()}>{t("save")}</Button>}
          {canApprove && <Button size="sm" disabled={busy} onClick={() => validate.mutate()}>{t("validate")}</Button>}
          {canUpdate && <Button size="sm" variant="outline" disabled={busy} onClick={() => cancel.mutate()}>{t("cancel")}</Button>}
        </div>
      )}
    </div>
  );
}
