"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/components/providers/confirm-provider";
import { RMA_QUERY_KEY, useRmaAssignments } from "@/components/rma/rma-notice";
import { SettingsPageHeader } from "@/components/settings/settings-ui";
import {
  AVAILABLE_RMA_TYPES,
  FACILITY_CATEGORIES,
  RMA_TYPES,
  assignmentFor,
  monthOf,
  proposedRmaType,
  type FacilityCategory,
  type RmaType,
} from "@/lib/rma/facility";

const toInput = (period: string) => `${period.slice(0, 4)}-${period.slice(4)}`;
const labelClass = "block text-[10px] font-bold uppercase text-slate-500";
const selectClass = "h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-blue-400";

// Settings > Category and RMA: which national monthly report the facility files, and from which
// month. Every save adds a line to the history; the API checks everything again.
export default function RmaSettingsPage() {
  const t = useTranslations("settings.rma");
  const format = useFormatter();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const { data: assignments = [], isLoading, isError } = useRmaAssignments();
  const [category, setCategory] = useState<FacilityCategory | "">("");
  const [rmaType, setRmaType] = useState<RmaType | "">("");
  // The month being reported is the previous one.
  const [month, setMonth] = useState(() => toInput(monthOf(new Date(), -1)));

  const current = assignmentFor(assignments, monthOf(new Date()));
  const monthLabel = (period: string) =>
    format.dateTime(new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(4)) - 1, 1)), { month: "long", year: "numeric", timeZone: "UTC" });

  const save = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/v1/settings/rma", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, rmaType, effectiveFrom: month.replace("-", "") }),
      });
      if (res.ok) return;
      const body = (await res.json().catch(() => null)) as { error?: string; periods?: string[] } | null;
      const key = `errors.${body?.error}`;
      throw new Error(body?.error && t.has(key) ? t(key, { periods: (body.periods ?? []).map(monthLabel).join(", ") }) : t("errors.save_failed"));
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: RMA_QUERY_KEY });
      setCategory("");
      setRmaType("");
      toast.success(t("saved"));
    },
    onError: (error) => toast.error(error.message),
  });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!category || !rmaType || !month) return;
    if (await confirm({ message: t("confirm", { type: t(`types.${rmaType}`), month: monthLabel(month.replace("-", "")) }), description: t("confirm_desc") })) save.mutate();
  };

  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-slate-400" />;
  if (isError) return <p className="text-sm text-red-600">{t("load_error")}</p>;

  return (
    <div className="space-y-6">
      <SettingsPageHeader title={t("title")} description={t("description")} />

      <div className="rounded border border-slate-200 bg-white p-4 shadow-sm">
        <p className={labelClass}>{t("current")}</p>
        <p className="mt-1 text-sm font-semibold text-slate-900">
          {current ? `${t(`types.${current.rmaType}`)} · ${t(`categories.${current.category}`)}` : t("none")}
        </p>
      </div>

      <form onSubmit={submit} className="space-y-4 rounded border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-4 @2xl:grid-cols-3">
          <label className="space-y-1">
            <span className={labelClass}>{t("category")}</span>
            <select
              required
              value={category}
              onChange={(e) => {
                const next = e.target.value as FacilityCategory | "";
                setCategory(next);
                setRmaType(next ? proposedRmaType(next) ?? "" : "");
              }}
              className={selectClass}
            >
              <option value="">{t("choose")}</option>
              {FACILITY_CATEGORIES.map((c) => <option key={c} value={c}>{t(`categories.${c}`)}</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <span className={labelClass}>{t("rma_type")}</span>
            <select required value={rmaType} onChange={(e) => setRmaType(e.target.value as RmaType | "")} className={selectClass}>
              <option value="">{t("choose")}</option>
              {RMA_TYPES.map((r) => <option key={r} value={r}>{t(`types.${r}`)}</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <span className={labelClass}>{t("effective_from")}</span>
            <Input type="month" required value={month} max={toInput(monthOf(new Date(), 12))} onChange={(e) => setMonth(e.target.value)} className="h-9 bg-white text-sm" />
          </label>
        </div>
        <div className="space-y-1 text-xs text-slate-500">
          {category && <p>{proposedRmaType(category) ? t("proposed") : t("ask_district")}</p>}
          <p>{t("effective_hint")}</p>
          {rmaType && !AVAILABLE_RMA_TYPES.includes(rmaType) && <p className="text-amber-700">{t("not_available_hint")}</p>}
        </div>
        <Button type="submit" size="sm" disabled={save.isPending}>
          {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} {t("save")}
        </Button>
      </form>

      {assignments.length > 0 && (
        <div className="overflow-x-auto rounded border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-xs">
            <caption className="px-4 py-3 text-left text-sm font-bold text-slate-900">{t("history")}</caption>
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
              <tr>
                {(["effective_from", "category", "rma_type", "status", "recorded_on"] as const).map((key) => <th key={key} scope="col" className="px-4 py-2">{t(key)}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {assignments.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2">{monthLabel(a.effectiveFrom)}</td>
                  <td className="px-4 py-2">{t(`categories.${a.category}`)}</td>
                  <td className="px-4 py-2 font-semibold">{t(`types.${a.rmaType}`)}</td>
                  <td className="px-4 py-2">{t(AVAILABLE_RMA_TYPES.includes(a.rmaType) ? "available" : "not_available")}</td>
                  <td className="px-4 py-2">{format.dateTime(a.createdAt, { dateStyle: "medium", timeStyle: "short" })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
