"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { RmaNotice } from "@/components/rma/rma-notice";
import { parseWeekPeriod, weekPeriodOf } from "@/lib/reports/week";
import { cn } from "@/lib/utils";
import { Loader2, Download, FileText } from "lucide-react";

function previousMonthPeriod(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const prev = new Date(Date.UTC(year, month - 1, 1));
  return `${prev.getUTCFullYear()}${String(prev.getUTCMonth() + 1).padStart(2, "0")}`;
}

function currentMonthPeriod(now: Date = new Date()): string {
  return `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

function toInputValue(period: string): string {
  return `${period.slice(0, 4)}-${period.slice(4, 6)}`;
}

function toPeriod(inputValue: string): string {
  return inputValue.replace("-", "");
}

const DAY_MS = 24 * 60 * 60 * 1000;
const SCOPES = ["month", "week", "mape"] as const;
type Scope = (typeof SCOPES)[number];
const FILE_PREFIX: Record<Scope, string> = { month: "RMA3", week: "Rapport_hebdomadaire", mape: "Surveillance_MAPE" };
const toDay = (date: Date): string => date.toISOString().slice(0, 10);

export function Rma3ReportGenerator() {
  const t = useTranslations("settings.reports");
  const format = useFormatter();
  // "month": the RMA. "week": the internal weekly report, same tables over one ISO week.
  // "mape": the weekly epidemiological surveillance sheet, its own document (docs/adr/0025).
  const [scope, setScope] = useState<Scope>("month");
  const [month, setMonth] = useState(() => previousMonthPeriod());
  // Any day of the wanted week; a day of last week by default.
  const [weekDay, setWeekDay] = useState(() => toDay(new Date(Date.now() - 7 * DAY_MS)));
  const weekPeriod = weekPeriodOf(new Date(`${weekDay}T00:00:00Z`));
  const week = parseWeekPeriod(weekPeriod);
  const period = scope === "month" ? month : weekPeriod;
  const formatDay = (date: Date) => format.dateTime(date, { dateStyle: "long", timeZone: "UTC" });
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const maxInputValue = toInputValue(currentMonthPeriod());

  const handleGenerate = async () => {
    setIsGenerating(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/settings/reports/${scope === "mape" ? "mape" : "rma3"}?period=${period}`);
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        setError(payload?.error === "invalid_period" ? t("invalid_period") : payload?.error ?? t("generate_error"));
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${FILE_PREFIX[scope]}_${period}.docx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      setError(t("generate_error"));
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl md:rounded border border-slate-200 shadow-sm p-4 md:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <FileText className="h-6 w-6 text-blue-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-lg font-bold text-slate-900">{t(scope === "mape" ? "mape_title" : "title")}</h2>
            <p className="text-xs text-slate-500 mt-1">{t(scope === "mape" ? "mape_description" : "description")}</p>
          </div>
        </div>

        <div className="inline-flex rounded border border-slate-300 p-0.5 text-xs" role="group" aria-label={t("scope_label")}>
          {SCOPES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={scope === value}
              onClick={() => {
                setScope(value);
                setError(null);
              }}
              className={cn("rounded px-3 py-1 font-medium", scope === value ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100")}
            >
              {t(`scope_${value}`)}
            </button>
          ))}
        </div>

        {scope === "month" ? <RmaNotice period={month} /> : <p className="rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">{t(scope === "mape" ? "mape_notice" : "week_notice")}</p>}

        <div className="flex items-end gap-3 flex-wrap">
          {scope === "month" ? (
            <div className="flex flex-col gap-1">
              <label htmlFor="rma3-period" className="text-xs font-medium text-slate-700">
                {t("period_label")}
              </label>
              <input
                id="rma3-period"
                type="month"
                value={toInputValue(month)}
                max={maxInputValue}
                onChange={(e) => e.target.value && setMonth(toPeriod(e.target.value))}
                className="h-9 rounded border border-slate-300 px-3 text-sm"
              />
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <label htmlFor="report-week-day" className="text-xs font-medium text-slate-700">
                {t("week_day_label")}
              </label>
              <input
                id="report-week-day"
                type="date"
                value={weekDay}
                max={toDay(new Date())}
                onChange={(e) => e.target.value && setWeekDay(e.target.value)}
                className="h-9 rounded border border-slate-300 px-3 text-sm"
              />
              {week && (
                <span className="text-[11px] text-slate-500">
                  {t("week_range", { week: Number(weekPeriod.slice(5)), year: weekPeriod.slice(0, 4), from: formatDay(week.start), to: formatDay(new Date(week.end.getTime() - DAY_MS)) })}
                </span>
              )}
            </div>
          )}
          <Button onClick={handleGenerate} disabled={isGenerating} className="h-9 text-xs">
            {isGenerating ? (
              <Loader2 className="h-3 w-3 animate-spin mr-2" />
            ) : (
              <Download className="h-3 w-3 mr-2" />
            )}
            {isGenerating ? t("generating") : t("generate_button")}
          </Button>
        </div>

        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>

      {/* The coverage card describes the RMA tables: the surveillance sheet has its own notice. */}
      {scope !== "mape" && (
        <div className="bg-white rounded-2xl md:rounded border border-slate-200 shadow-sm p-4 md:p-6 space-y-2">
          <h3 className="text-sm font-bold text-slate-900">{t("coverage_title")}</h3>
          <p className="text-xs text-slate-600">{t("coverage_included")}</p>
          <p className="text-xs text-slate-500">{t("coverage_excluded")}</p>
        </div>
      )}
    </div>
  );
}
