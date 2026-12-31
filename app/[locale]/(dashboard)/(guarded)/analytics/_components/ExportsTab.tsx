"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Download, Loader2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/components/providers/confirm-provider";
import { ApiError } from "@/lib/api-client";
import { COLUMNS, DATASET_IDS, EXPORT_LEVELS, PERSONAL_DATASETS, type DatasetId, type ExportLevel } from "@/lib/analytics/catalog";
import { useAppStore } from "@/lib/store/useAppStore";
import { selectClass, useAnalyticsError } from "./shared";

// An anonymised CSV meant to leave the facility. The server decides everything (rights,
// period, what is hidden); this form only asks, and says what the file will contain.

interface ExportResult {
  rows: number;
  suppressedCells: number;
  excludedSensitive: number;
}

// "2026-05" for a date, in the browser's own calendar: only a default for the form.
const monthInput = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

async function requestExport(body: { dataset: DatasetId; level: ExportLevel; from: string; to: string }): Promise<ExportResult> {
  const response = await fetch("/api/v1/analytics/exports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) {
    const failure = (await response.json().catch(() => null)) as { error?: unknown } | null;
    throw new ApiError(response.status, typeof failure?.error === "string" ? failure.error : `HTTP ${response.status}`);
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  // Same name as the server's Content-Disposition, rebuilt from the values just accepted.
  link.download = `medcare-${body.dataset}-${body.level}-${body.from}_${body.to}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  const header = (name: string) => Number(response.headers.get(name) ?? 0);
  return { rows: header("X-Export-Rows"), suppressedCells: header("X-Export-Suppressed-Cells"), excludedSensitive: header("X-Export-Excluded-Sensitive") };
}

export function ExportsTab() {
  const t = useTranslations("analytics");
  const apiError = useAnalyticsError();
  const confirm = useConfirm();
  const canSeeSensitive = useAppStore((state) => state.hasPermission("MODULE_HIV", "read"));
  const [dataset, setDataset] = useState<DatasetId>("activity");
  const [level, setLevel] = useState<ExportLevel>("aggregated");
  const [to, setTo] = useState(() => monthInput(new Date()));
  const [from, setFrom] = useState(() => {
    const start = new Date();
    start.setMonth(start.getMonth() - 11, 1);
    return monthInput(start);
  });

  const personal = PERSONAL_DATASETS.has(dataset);

  const exportFile = useMutation({
    mutationFn: () => requestExport({ dataset, level, from, to }),
    onSuccess: (result) => {
      toast.success(t("export_done", { count: result.rows }));
      if (result.suppressedCells > 0) toast.info(t("export_suppressed", { count: result.suppressedCells }));
      if (result.excludedSensitive > 0) toast.info(t("export_excluded", { count: result.excludedSensitive }));
    },
    onError: (error) => toast.error(apiError(error)),
  });

  const submit = async () => {
    // A detailed file about people is pseudonymised, not anonymous: the person exporting it
    // must know before it exists.
    if (personal && level === "detailed" && !(await confirm({ message: t("detailed_confirm"), tone: "danger" }))) return;
    exportFile.mutate();
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]">
      <div className="space-y-4">
        <label className="block space-y-1">
          <span className="block text-[10px] font-bold uppercase text-slate-500">{t("dataset")}</span>
          <select value={dataset} onChange={(e) => setDataset(e.target.value as DatasetId)} className={`${selectClass} w-full`}>
            {DATASET_IDS.map((id) => (
              <option key={id} value={id}>{t(`datasets.${id}.name`)}</option>
            ))}
          </select>
          <span className="block text-[11px] text-slate-500">{t(`datasets.${dataset}.description`)}</span>
        </label>

        <fieldset className="space-y-2">
          <legend className="text-[10px] font-bold uppercase text-slate-500">{t("level")}</legend>
          {EXPORT_LEVELS.map((value) => (
            <label key={value} className="flex cursor-pointer items-start gap-2 rounded-md border border-slate-200 p-2 has-checked:border-slate-400 has-checked:bg-slate-50">
              <input type="radio" name="level" value={value} checked={level === value} onChange={() => setLevel(value)} className="mt-0.5" />
              <span>
                <span className="block text-xs font-medium text-slate-900">{t(`levels.${value}.name`)}</span>
                <span className="block text-[11px] text-slate-500">{t(personal ? `levels.${value}.personal` : `levels.${value}.articles`)}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="block text-[10px] font-bold uppercase text-slate-500">{t("from")}</span>
            <Input type="month" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="h-8 text-xs" />
          </label>
          <label className="space-y-1">
            <span className="block text-[10px] font-bold uppercase text-slate-500">{t("to")}</span>
            <Input type="month" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="h-8 text-xs" />
          </label>
        </div>
        <p className="text-[11px] text-slate-500">{t("period_hint")}</p>

        {personal && level === "detailed" && (
          <p className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {t("detailed_warning")}
          </p>
        )}
        {dataset === "morbidity" && <p className="text-[11px] text-slate-500">{t(level === "detailed" ? "sensitive_detailed" : canSeeSensitive ? "sensitive_aggregated_included" : "sensitive_aggregated_excluded")}</p>}

        <Button size="sm" disabled={exportFile.isPending || !from || !to} onClick={() => void submit()}>
          {exportFile.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} {t("export")}
        </Button>
        <p className="text-[11px] text-slate-500">{t("audit_hint")}</p>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900">{t("dictionary_title")}</h2>
        <p className="text-[11px] text-slate-500">{t("dictionary_hint")}</p>
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-[10px] uppercase text-slate-500">
              <th className="py-1 pr-3 font-semibold">{t("column")}</th>
              <th className="py-1 font-semibold">{t("meaning")}</th>
            </tr>
          </thead>
          <tbody>
            {COLUMNS[dataset][level].map((column) => (
              <tr key={column} className="border-b border-slate-100 align-top">
                <td className="py-1.5 pr-3 font-mono text-[11px] text-slate-900">{column}</td>
                <td className="py-1.5 text-slate-600">{t(`columns.${column}`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
