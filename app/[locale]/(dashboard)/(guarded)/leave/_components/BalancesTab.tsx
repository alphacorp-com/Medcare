"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, jsonInit, selectClass } from "@/components/programs/form-bits";
import { apiFetch } from "@/lib/api-client";
import { LEAVE_KEYS, useLeaveError, type StaffBalance } from "./shared";

type StaffRow = { id: string; fullName: string; cadre: string; balances: StaffBalance[] };
type Editing = { staff: StaffRow; balance: StaffBalance };

// Balances of everyone in post for one year (MODULE_HR read). With MODULE_HR update: set one
// person's entitlement, and carry last year's unused days over.
export function BalancesTab({ canSet }: { canSet: boolean }) {
  const t = useTranslations("leave");
  const leaveError = useLeaveError();
  const queryClient = useQueryClient();
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [editing, setEditing] = useState<Editing | null>(null);

  const balances = useQuery({ queryKey: [LEAVE_KEYS.balances, year], queryFn: () => apiFetch<{ data: { staff: StaffRow[] } }>(`/api/v1/hr/leave/balances?year=${year}`) });
  const staff = balances.data?.data.staff ?? [];
  const types = new Map<string, string>();
  for (const member of staff) for (const balance of member.balances) types.set(balance.typeId, balance.typeName);
  const columns = [...types.entries()].sort((a, b) => a[1].localeCompare(b[1]));

  const carryOver = useMutation({
    mutationFn: () => apiFetch<{ data: { balances: number } }>("/api/v1/hr/leave/balances/carry-over", jsonInit("POST", { fromYear: currentYear - 1 })),
    onSuccess: (result) => {
      toast.success(t("carried_over", { count: result.data.balances, year: currentYear }));
      queryClient.invalidateQueries({ queryKey: [LEAVE_KEYS.balances] });
      queryClient.invalidateQueries({ queryKey: [LEAVE_KEYS.me] });
    },
    onError: (error) => toast.error(leaveError(error)),
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <select value={year} onChange={(e) => setYear(Number(e.target.value))} className={`${selectClass} w-28`} aria-label={t("year")}>
          {[currentYear + 1, currentYear, currentYear - 1, currentYear - 2].map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
        {canSet && (
          <Button size="sm" variant="outline" className="h-8 text-xs" disabled={carryOver.isPending} title={t("carry_over_hint")} onClick={() => carryOver.mutate()}>
            {t("carry_over", { from: currentYear - 1, to: currentYear })}
          </Button>
        )}
      </div>

      <div className="overflow-x-auto rounded border border-slate-200 bg-white shadow-sm">
        {balances.isLoading ? (
          <div className="flex h-32 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : balances.isError ? (
          <p className="p-4 text-xs text-red-600">{leaveError(balances.error)}</p>
        ) : columns.length === 0 ? (
          <p className="p-6 text-center text-xs italic text-slate-400">{t("no_quota_types")}</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                <th className="px-3 py-2">{t("staff_member")}</th>
                {columns.map(([id, name]) => <th key={id} className="px-3 py-2">{name}</th>)}
              </tr>
            </thead>
            <tbody>
              {staff.map((member) => (
                <tr key={member.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-3 py-2 font-medium text-slate-800">{member.fullName}</td>
                  {columns.map(([id]) => {
                    const balance = member.balances.find((candidate) => candidate.typeId === id);
                    if (!balance) return <td key={id} className="px-3 py-2 text-slate-300">—</td>;
                    const { summary } = balance;
                    return (
                      <td key={id} className="px-3 py-2">
                        <span className={summary.remaining !== null && summary.remaining < 0 ? "font-semibold text-red-700" : "font-semibold text-slate-900"}>{summary.remaining}</span>
                        <span className="text-slate-500"> / {(summary.entitled ?? 0) + summary.carried}</span>
                        {summary.pending > 0 && <span className="ml-1 text-[10px] text-amber-700">({t("awaiting_short", { count: summary.pending })})</span>}
                        {canSet && (
                          <button type="button" className="ml-2 text-slate-400 hover:text-blue-600" aria-label={t("set_balance")} onClick={() => setEditing({ staff: member, balance })}><Pencil className="inline h-3 w-3" /></button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="text-[11px] text-slate-500">{t("balances_legend")}</p>

      {editing && <BalanceDialog editing={editing} year={year} onClose={() => setEditing(null)} />}
    </div>
  );
}

function BalanceDialog({ editing, year, onClose }: { editing: Editing; year: number; onClose: () => void }) {
  const t = useTranslations("leave");
  const leaveError = useLeaveError();
  const queryClient = useQueryClient();
  const [entitled, setEntitled] = useState(String(editing.balance.summary.entitled ?? 0));
  const [carried, setCarried] = useState(String(editing.balance.summary.carried));
  const valid = (value: string) => /^\d{1,3}$/.test(value) && Number(value) <= 366;

  const save = useMutation({
    mutationFn: () => apiFetch("/api/v1/hr/leave/balances", jsonInit("PUT", { staffMemberId: editing.staff.id, leaveTypeId: editing.balance.typeId, year, entitledDays: Number(entitled), carriedDays: Number(carried) })),
    onSuccess: () => {
      toast.success(t("balance_saved"));
      queryClient.invalidateQueries({ queryKey: [LEAVE_KEYS.balances] });
      queryClient.invalidateQueries({ queryKey: [LEAVE_KEYS.me] });
      onClose();
    },
    onError: (error) => toast.error(leaveError(error)),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader><DialogTitle>{editing.staff.fullName} — {editing.balance.typeName} ({year})</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("entitled")}><Input type="number" min={0} max={366} value={entitled} onChange={(e) => setEntitled(e.target.value)} className="h-8 text-xs" /></Field>
          <Field label={t("carried")}><Input type="number" min={0} max={366} value={carried} onChange={(e) => setCarried(e.target.value)} className="h-8 text-xs" /></Field>
          <p className="col-span-2 text-[11px] text-slate-500">{t("balance_hint")}</p>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>{t("close")}</Button>
          <Button size="sm" disabled={!valid(entitled) || !valid(carried) || save.isPending} onClick={() => save.mutate()}>{t("save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
