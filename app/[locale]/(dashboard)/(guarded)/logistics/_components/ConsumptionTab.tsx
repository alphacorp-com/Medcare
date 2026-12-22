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
import { JSON_HEADERS, useDepots } from "./depots";
import { QueryState, useLogisticsError } from "./query-state";

type Row = { id: string; number: string; consumedAt: string; reason: string | null; lineCount: number; location: { name: string } };

const KEY = ["logistics", "consumptions"];
const selectClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs";

export function ConsumptionTab({ canCreate }: { canCreate: boolean }) {
  const t = useTranslations("logistics.consumption");
  const [creating, setCreating] = useState(false);
  const query = useQuery({ queryKey: KEY, queryFn: () => apiFetch<{ data: Row[] }>("/api/v1/logistics/consumptions") });
  const rows = query.data?.data ?? [];
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">{t("help")}</p>
      {canCreate && <Button size="sm" className="h-8 text-xs" onClick={() => setCreating(true)}>{t("new")}</Button>}
      <QueryState isLoading={query.isLoading} error={query.error} isEmpty={rows.length === 0} emptyLabel={t("empty")} />
      {rows.map((row) => (
        <div key={row.id} className="rounded-lg border border-slate-200 bg-white p-3">
          <p className="text-sm font-semibold text-slate-900">{row.number} · {row.location.name}</p>
          <p className="text-xs text-slate-500">{new Date(row.consumedAt).toLocaleDateString()} · {t("lines_count", { count: row.lineCount })}{row.reason ? ` · ${row.reason}` : ""}</p>
        </div>
      ))}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"><ConsumptionForm onDone={() => setCreating(false)} /></DialogContent>
      </Dialog>
    </div>
  );
}

function ConsumptionForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations("logistics.consumption");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  // Only a tracked service depot can be declared against (the server refuses the others).
  const depots = useDepots().filter((d) => d.isTracked && !d.isCentral);
  const [locationId, setLocationId] = useState("");
  const [consumedAt, setConsumedAt] = useState("");
  const [reason, setReason] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([emptyLine()]);
  const save = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/logistics/consumptions", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ locationId, consumedAt: consumedAt || null, reason: reason || null, lines: lines.map((l) => ({ itemId: l.itemId, quantity: Number(l.quantity) })) }),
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
      <DialogHeader><DialogTitle>{t("new")}</DialogTitle></DialogHeader>
      <select aria-label={t("depot")} className={selectClass} value={locationId} onChange={(e) => setLocationId(e.target.value)} required>
        <option value="">{depots.length === 0 ? t("no_depot") : t("depot")}</option>
        {depots.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select>
      <Input aria-label={t("date")} type="date" value={consumedAt} onChange={(e) => setConsumedAt(e.target.value)} />
      <Input aria-label={t("reason")} placeholder={t("reason")} value={reason} onChange={(e) => setReason(e.target.value)} />
      <ArticleLines mode="request" packagings={false} lines={lines} onChange={setLines} />
      <Button type="submit" className="w-full" disabled={save.isPending}>{t("save")}</Button>
    </form>
  );
}
