"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Check, jsonInit } from "@/components/programs/form-bits";
import { apiFetch } from "@/lib/api-client";
import { STAFF_CADRES_BY_CODE } from "@/lib/hr/cadres";
import { LEAVE_KEYS, StatusBadge, useLeaveError, usePeriod, useTypeLabel, type LeaveDetail } from "./shared";

type Action = "opinion_favourable" | "opinion_unfavourable" | "approve" | "reject" | "cancel";

// One request: who, when, the team's cover over the period, the head's opinion, and the
// actions the server says this viewer may take (`allowed`).
export function LeaveDetailDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTranslations("leave");
  const leaveError = useLeaveError();
  const period = usePeriod();
  const typeLabel = useTypeLabel();
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [documentReceived, setDocumentReceived] = useState(false);

  const detail = useQuery({ queryKey: [LEAVE_KEYS.detail, id], queryFn: () => apiFetch<{ data: LeaveDetail }>(`/api/v1/hr/leave/requests/${id}`) });
  const act = useMutation({
    mutationFn: (action: Action) => {
      const body =
        action === "opinion_favourable" || action === "opinion_unfavourable"
          ? { action: "opinion", opinion: action === "opinion_favourable" ? "favourable" : "unfavourable", note }
          : action === "approve"
            ? { action, note, documentReceived }
            : { action, note };
      return apiFetch<{ data: { shiftsMarked?: number } }>(`/api/v1/hr/leave/requests/${id}`, jsonInit("PATCH", body));
    },
    onSuccess: (result, action) => {
      toast.success(t(`done_${action}`));
      if (action === "approve" && result.data.shiftsMarked) toast.info(t("shifts_marked", { count: result.data.shiftsMarked }));
      for (const key of [LEAVE_KEYS.me, LEAVE_KEYS.requests, LEAVE_KEYS.balances, LEAVE_KEYS.detail]) queryClient.invalidateQueries({ queryKey: [key] });
      if (action === "opinion_favourable" || action === "opinion_unfavourable") setNote("");
      else onClose();
    },
    onError: (error) => toast.error(leaveError(error)),
  });

  const request = detail.data?.data;
  const canAct = request && (request.allowed.opinion || request.allowed.approve || request.allowed.reject || request.allowed.cancel);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader><DialogTitle>{t("request_title")}</DialogTitle></DialogHeader>
        {detail.isLoading ? (
          <div className="flex h-24 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : !request ? (
          <p className="text-xs text-red-600">{leaveError(detail.error)}</p>
        ) : (
          <div className="space-y-3 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-slate-900">{request.staff.fullName}</div>
                <div className="text-slate-500">{[STAFF_CADRES_BY_CODE.get(request.staff.cadre)?.label ?? request.staff.cadre, request.staff.departmentName].filter(Boolean).join(" · ")}</div>
              </div>
              <StatusBadge status={request.status} />
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-2">
              <div className="font-semibold text-slate-800">{typeLabel(request)}</div>
              <div className="text-slate-600">{period(request)}</div>
              {request.reason && <div className="mt-1 whitespace-pre-wrap text-slate-700">{request.reason}</div>}
              {request.type === null && <div className="mt-1 text-[11px] text-slate-500">{t("hidden_details")}</div>}
              {request.requestedByName && !request.isOwn && <div className="mt-1 text-[11px] text-slate-500">{t("filed_by", { name: request.requestedByName })}</div>}
            </div>

            {request.cover && (
              <div className={`rounded border p-2 ${request.cover.colleagues > 0 && request.cover.present === 0 ? "border-red-200 bg-red-50 text-red-800" : "border-slate-200 bg-white text-slate-700"}`}>
                <div className="font-semibold">{t("cover_title")}</div>
                {request.cover.colleagues === 0 ? t("cover_alone") : t("cover_line", { present: request.cover.present, colleagues: request.cover.colleagues, onLeave: request.cover.onLeave })}
              </div>
            )}

            {request.headOpinion && (
              <div className="rounded border border-slate-200 bg-white p-2">
                <span className="font-semibold">{t("head_opinion")} : </span>
                <span className={request.headOpinion === "favourable" ? "text-green-700" : "text-red-700"}>{t(`opinion_${request.headOpinion}`)}</span>
                {request.headOpinionByName && <span className="text-slate-500"> — {request.headOpinionByName}</span>}
                {request.headOpinionNote && <div className="mt-0.5 text-slate-600">{request.headOpinionNote}</div>}
              </div>
            )}

            {request.status !== "pending" && (request.decidedByName || request.decisionNote) && (
              <div className="rounded border border-slate-200 bg-white p-2">
                {request.decidedByName && <div>{t("decided_by", { name: request.decidedByName })}</div>}
                {request.decisionNote && <div className="text-slate-600">{t("decision_note")} : {request.decisionNote}</div>}
              </div>
            )}

            {canAct && (
              <div className="space-y-2 border-t border-slate-200 pt-3">
                <textarea value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} rows={2} placeholder={t("note_placeholder")} className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400" />
                {request.allowed.approve && request.type?.requiresDocument && <Check label={t("document_received")} checked={documentReceived} onChange={setDocumentReceived} />}
                <div className="flex flex-wrap justify-end gap-2">
                  {request.allowed.opinion && (
                    <>
                      <Button size="sm" variant="outline" className="h-8 text-xs" disabled={act.isPending} onClick={() => act.mutate("opinion_unfavourable")}>{t("give_unfavourable")}</Button>
                      <Button size="sm" variant="outline" className="h-8 text-xs" disabled={act.isPending} onClick={() => act.mutate("opinion_favourable")}>{t("give_favourable")}</Button>
                    </>
                  )}
                  {request.allowed.cancel && <Button size="sm" variant="outline" className="h-8 text-xs" disabled={act.isPending} onClick={() => act.mutate("cancel")}>{request.isOwn ? t("withdraw") : t("cancel_leave")}</Button>}
                  {request.allowed.reject && <Button size="sm" variant="outline" className="h-8 border-red-200 text-xs text-red-700 hover:bg-red-50" disabled={act.isPending || !note.trim()} title={note.trim() ? undefined : t("reject_needs_note")} onClick={() => act.mutate("reject")}>{t("reject")}</Button>}
                  {request.allowed.approve && <Button size="sm" className="h-8 bg-green-600 text-xs text-white hover:bg-green-700" disabled={act.isPending} onClick={() => act.mutate("approve")}>{t("approve")}</Button>}
                </div>
                {request.allowed.reject && !note.trim() && <p className="text-right text-[10px] text-slate-500">{t("reject_needs_note")}</p>}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
