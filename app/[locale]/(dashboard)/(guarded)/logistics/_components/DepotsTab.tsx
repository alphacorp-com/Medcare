"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import { QueryState, useLogisticsError } from "./query-state";

type Depot = { id: string; code: string; name: string; isCentral: boolean; isTracked: boolean };

const KEY = ["logistics", "depots"];

export function DepotsTab({ canUpdate }: { canUpdate: boolean }) {
  const t = useTranslations("logistics.depots");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: () => apiFetch<{ data: Depot[] }>("/api/v1/logistics/depots") });
  const depots = query.data?.data ?? [];

  const update = useMutation({
    mutationFn: ({ id, ...role }: { id: string; isCentral?: boolean; isTracked?: boolean }) =>
      apiFetch(`/api/v1/logistics/depots/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(role) }),
    onError: (error) => toast.error(message(error)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });

  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">{t("help")}</p>
      <QueryState isLoading={query.isLoading} error={query.error} isEmpty={depots.length === 0} emptyLabel={t("empty")} />
      {depots.map((depot) => (
        <div key={depot.id} className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-slate-900">{depot.name}</p>
            <p className="text-xs text-slate-500">
              <span className="font-mono">{depot.code}</span> · {depot.isCentral ? t("central") : depot.isTracked ? t("tracked") : t("untracked")}
            </p>
          </div>
          {canUpdate && !depot.isCentral && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" className="h-8 text-xs" disabled={update.isPending} onClick={() => update.mutate({ id: depot.id, isTracked: !depot.isTracked })}>
                {depot.isTracked ? t("stop_tracking") : t("start_tracking")}
              </Button>
              <Button variant="outline" size="sm" className="h-8 text-xs" disabled={update.isPending} onClick={() => update.mutate({ id: depot.id, isCentral: true })}>
                {t("make_central")}
              </Button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
