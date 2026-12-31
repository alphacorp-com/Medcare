"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { jsonInit } from "@/components/programs/form-bits";
import { apiFetch } from "@/lib/api-client";
import { RequestLeaveDialog } from "./RequestLeaveDialog";
import { LEAVE_KEYS, StatusBadge, useLeaveError, usePeriod, useTypeLabel, type LeaveRequest, type MyLeave } from "./shared";

// The caller's own balances and requests of the year.
export function MyLeaveTab({ data }: { data: MyLeave }) {
  const t = useTranslations("leave");
  const leaveError = useLeaveError();
  const period = usePeriod();
  const typeLabel = useTypeLabel();
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);

  const withdraw = useMutation({
    mutationFn: (request: LeaveRequest) => apiFetch(`/api/v1/hr/leave/requests/${request.id}`, jsonInit("PATCH", { action: "cancel" })),
    onSuccess: () => {
      toast.success(t("withdrawn"));
      for (const key of [LEAVE_KEYS.me, LEAVE_KEYS.requests, LEAVE_KEYS.balances]) queryClient.invalidateQueries({ queryKey: [key] });
    },
    onError: (error) => toast.error(leaveError(error)),
  });

  if (!data.staff) {
    return <p className="rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{t("not_linked")}</p>;
  }
  const quotas = data.balances.filter((balance) => balance.summary.entitled !== null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-800">{t("my_balances", { year: data.year })}</h2>
        <Button size="sm" className="h-8 text-xs" onClick={() => setAsking(true)}><Plus className="mr-1 h-3.5 w-3.5" /> {t("request_leave")}</Button>
      </div>

      {quotas.length === 0 ? (
        <p className="text-xs italic text-slate-400">{t("no_quota")}</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {quotas.map(({ typeId, typeName, summary }) => (
            <div key={typeId} className="rounded border border-slate-200 bg-white p-3 shadow-sm">
              <div className="text-xs font-semibold text-slate-700">{typeName}</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">{summary.remaining}<span className="ml-1 text-xs font-medium text-slate-500">{t("days_left")}</span></div>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                <dt>{t("entitled")}</dt><dd className="text-right font-medium">{summary.entitled}</dd>
                {summary.carried > 0 && <><dt>{t("carried")}</dt><dd className="text-right font-medium">{summary.carried}</dd></>}
                <dt>{t("taken")}</dt><dd className="text-right font-medium">{summary.approved}</dd>
                {summary.pending > 0 && <><dt>{t("awaiting")}</dt><dd className="text-right font-medium">{summary.pending}</dd></>}
              </dl>
            </div>
          ))}
        </div>
      )}

      <h2 className="text-sm font-semibold text-slate-800">{t("my_requests", { year: data.year })}</h2>
      {data.requests.length === 0 ? (
        <p className="text-xs italic text-slate-400">{t("no_requests")}</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded border border-slate-200 bg-white shadow-sm">
          {data.requests.map((request) => (
            <li key={request.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-800">{typeLabel(request)}</div>
                <div className="text-[11px] text-slate-600">{period(request)}</div>
                {request.decisionNote && <div className="mt-0.5 text-[11px] text-slate-500">{t("decision_note")} : {request.decisionNote}</div>}
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={request.status} />
                {request.allowed.cancel && (
                  <Button size="sm" variant="outline" className="h-7 text-xs" disabled={withdraw.isPending} onClick={() => withdraw.mutate(request)}>{t("withdraw")}</Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {asking && <RequestLeaveDialog forOthers={false} onClose={() => setAsking(false)} />}
    </div>
  );
}
