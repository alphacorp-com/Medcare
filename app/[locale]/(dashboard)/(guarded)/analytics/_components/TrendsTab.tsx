"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { apiFetch, shouldRetry } from "@/lib/api-client";
import { LineChart, Sparkline, StackedBarChart, type ChartSeries } from "./charts";
import { selectClass, useAnalyticsError, type Series, type Trends } from "./shared";

// Monthly series ending with the current month. They describe what was recorded; nothing
// here is a forecast.

const SPANS = [12, 24] as const;

function Card({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
      <div>
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        <p className="text-[11px] text-slate-500">{hint}</p>
      </div>
      {children}
    </section>
  );
}

export function TrendsTab() {
  const t = useTranslations("analytics");
  const format = useFormatter();
  const apiError = useAnalyticsError();
  const [span, setSpan] = useState<(typeof SPANS)[number]>(12);
  const query = useQuery({
    queryKey: ["analytics", "trends", span],
    queryFn: () => apiFetch<{ data: Trends }>(`/api/v1/analytics/trends?months=${span}`),
    retry: shouldRetry,
  });

  // A month key is rendered from its 15th at noon UTC: the same month in every time zone.
  const monthLabel = (month: string) => format.dateTime(new Date(`${month}-15T12:00:00Z`), { month: "short", year: "2-digit", timeZone: "UTC" });
  const count = (value: number) => format.number(value, { maximumFractionDigits: 0 });
  const quantity = (value: number) => format.number(value, { maximumFractionDigits: 3 });
  const compact = (value: number) => format.number(value, { notation: "compact", maximumFractionDigits: 1 });

  const chartText = { emptyLabel: t("empty"), tableLabel: t("show_table"), monthHeader: t("month") };
  const named = (series: Series[], namespace: "stay_types" | "billing_parts"): ChartSeries[] =>
    series.map((s) => ({ key: s.key, values: s.values, name: t.has(`${namespace}.${s.key}`) ? t(`${namespace}.${s.key}`) : s.key }));

  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2 text-xs text-slate-600">
        {t("span")}
        <select value={span} onChange={(e) => setSpan(Number(e.target.value) as (typeof SPANS)[number])} className={selectClass}>
          {SPANS.map((value) => (
            <option key={value} value={value}>{t("span_months", { count: value })}</option>
          ))}
        </select>
      </label>

      {query.isLoading && <Loader2 className="h-5 w-5 animate-spin text-slate-400" />}
      {query.isError && <p className="text-xs text-red-600">{apiError(query.error)}</p>}

      {query.data && (
        <TrendsCharts trends={query.data.data} monthLabel={monthLabel} count={count} quantity={quantity} compact={compact} chartText={chartText} named={named} />
      )}
    </div>
  );
}

interface TrendsChartsProps {
  trends: Trends;
  monthLabel: (month: string) => string;
  count: (value: number) => string;
  quantity: (value: number) => string;
  compact: (value: number) => string;
  chartText: { emptyLabel: string; tableLabel: string; monthHeader: string };
  named: (series: Series[], namespace: "stay_types" | "billing_parts") => ChartSeries[];
}

function TrendsCharts({ trends, monthLabel, count, quantity, compact, chartText, named }: TrendsChartsProps) {
  const t = useTranslations("analytics");
  const { months } = trends;
  // The three shares add up to what was billed, so they stack; the total is the bar's height.
  const billingParts = trends.billing.filter((s) => s.key !== "amount");
  const billed = trends.billing.find((s) => s.key === "amount")?.total ?? 0;

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card title={t("stays_title")} hint={t("stays_hint")}>
        <LineChart months={months} series={named(trends.stays, "stay_types")} monthLabel={monthLabel} formatValue={count} ariaLabel={t("stays_title")} {...chartText} />
      </Card>

      <Card title={t("billing_title")} hint={t("billing_hint", { total: count(billed) })}>
        <StackedBarChart months={months} series={named(billingParts, "billing_parts")} monthLabel={monthLabel} formatValue={compact} ariaLabel={t("billing_title")} {...chartText} />
      </Card>

      <Card title={t("diagnoses_title")} hint={t("diagnoses_hint")}>
        <Ranking series={trends.diagnoses} nameHeader={t("diagnosis")} formatValue={count} monthLabel={monthLabel} months={months} describe={(s) => s.label ?? ""} />
      </Card>

      <Card title={t("consumption_title")} hint={t("consumption_hint")}>
        <Ranking series={trends.consumption} nameHeader={t("article")} formatValue={quantity} monthLabel={monthLabel} months={months} describe={(s) => s.label ?? ""} />
      </Card>
    </div>
  );
}

interface RankingProps {
  series: Series[];
  months: string[];
  nameHeader: string;
  formatValue: (value: number) => string;
  monthLabel: (month: string) => string;
  // The ICD-10 label, or the unit of the article.
  describe: (series: Series) => string;
}

// A ranking with one small line per row: the rows have different scales (and, for articles,
// different units), so they never share an axis.
function Ranking({ series, months, nameHeader, formatValue, monthLabel, describe }: RankingProps) {
  const t = useTranslations("analytics");
  if (series.length === 0) return <p className="py-6 text-center text-xs text-slate-400">{t("empty")}</p>;
  const last = months.length - 1;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-slate-200 text-left text-[10px] uppercase text-slate-500">
            <th className="py-1 pr-3 font-semibold">{nameHeader}</th>
            <th className="py-1 pr-3 font-semibold">{t("evolution")}</th>
            <th className="py-1 pr-3 text-right font-semibold">{monthLabel(months[last])}</th>
            <th className="py-1 text-right font-semibold">{t("total")}</th>
          </tr>
        </thead>
        <tbody>
          {series.map((s) => (
            <tr key={s.key} className="border-b border-slate-100">
              <td className="max-w-56 py-1.5 pr-3">
                <span className="font-medium text-slate-900">{s.key}</span>
                {describe(s) && <span className="block truncate text-[11px] text-slate-500">{describe(s)}</span>}
              </td>
              <td className="py-1.5 pr-3">
                <Sparkline values={s.values} title={months.map((month, i) => `${monthLabel(month)}: ${formatValue(s.values[i])}`).join(", ")} />
              </td>
              <td className="py-1.5 pr-3 text-right tabular-nums text-slate-700">{formatValue(s.values[last])}</td>
              <td className="py-1.5 text-right font-semibold tabular-nums text-slate-900">{formatValue(s.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
