"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { LeaveDetailDialog } from "./LeaveDetailDialog";
import { RequestLeaveDialog } from "./RequestLeaveDialog";
import { LEAVE_KEYS, StatusBadge, useLeaveError, usePeriod, useTypeLabel, type LeaveRequest, type LeaveStatus } from "./shared";

const FILTERS: (LeaveStatus | "all")[] = ["pending", "approved", "rejected", "cancelled", "all"];

// Requests the viewer may see: all of them with MODULE_HR read, otherwise those of the
// services they head (the server scopes the list).
export function RequestsTab({ canFileForOthers }: { canFileForOthers: boolean }) {
  const t = useTranslations("leave");
  const leaveError = useLeaveError();
  const period = usePeriod();
  const typeLabel = useTypeLabel();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("pending");
  const [openId, setOpenId] = useState<string | null>(null);
  const [filing, setFiling] = useState(false);

  const requests = useQuery({
    queryKey: [LEAVE_KEYS.requests, filter],
    queryFn: () => apiFetch<{ data: LeaveRequest[] }>(`/api/v1/hr/leave/requests${filter === "all" ? "" : `?status=${filter}`}`),
  });
  const rows = requests.data?.data ?? [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex w-fit flex-wrap rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
          {FILTERS.map((option) => (
            <button key={option} type="button" onClick={() => setFilter(option)} className={cn("h-8 rounded-md px-3 text-xs font-medium transition-colors", filter === option ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50")}>
              {option === "all" ? t("filter_all") : t(`status_${option}`)}
            </button>
          ))}
        </div>
        {canFileForOthers && <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setFiling(true)}><Plus className="mr-1 h-3.5 w-3.5" /> {t("file_for_someone")}</Button>}
      </div>

      <div className="rounded border border-slate-200 bg-white shadow-sm">
        {requests.isLoading ? (
          <div className="flex h-32 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : requests.isError ? (
          <p className="p-4 text-xs text-red-600">{leaveError(requests.error)}</p>
        ) : rows.length === 0 ? (
          <p className="p-6 text-center text-xs italic text-slate-400">{t("no_requests_filter")}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((request) => (
              <li key={request.id}>
                <button type="button" onClick={() => setOpenId(request.id)} className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-800">{request.staff.fullName}{request.staff.departmentName && <span className="font-normal text-slate-500"> · {request.staff.departmentName}</span>}</div>
                    <div className="text-[11px] text-slate-600">{typeLabel(request)} · {period(request)}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    {request.status === "pending" && request.headOpinion && (
                      <span className={cn("text-[10px] font-semibold", request.headOpinion === "favourable" ? "text-green-700" : "text-red-700")}>{t(`opinion_${request.headOpinion}`)}</span>
                    )}
                    <StatusBadge status={request.status} />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {openId && <LeaveDetailDialog id={openId} onClose={() => setOpenId(null)} />}
      {filing && <RequestLeaveDialog forOthers onClose={() => setFiling(false)} />}
    </div>
  );
}
