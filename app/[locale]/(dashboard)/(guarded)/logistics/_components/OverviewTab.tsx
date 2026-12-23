"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { apiFetch } from "@/lib/api-client";
import type { Overview } from "@/lib/logistics/overview";
import type { LogisticsTab } from "@/lib/logistics/navigation";
import { QueryState } from "./query-state";

type Tone = "alert" | "warn" | "todo";
type Card = { key: string; count: number; tone: Tone; tab: LogisticsTab; sample?: { id: string; label: string }[] };

const TONES: Record<Tone, string> = {
  alert: "border-red-200 bg-red-50 text-red-800",
  warn: "border-amber-200 bg-amber-50 text-amber-800",
  todo: "border-blue-200 bg-blue-50 text-blue-800",
};

// Everything that needs attention, as counters that open the list holding them. A counter at zero
// is shown quietly: the page tells that all is in order rather than staying blank.
export function OverviewTab({ onOpen }: { onOpen: (tab: LogisticsTab) => void }) {
  const t = useTranslations("logistics.overview");
  const query = useQuery({ queryKey: ["logistics", "overview"], queryFn: () => apiFetch<{ data: Overview }>("/api/v1/logistics/overview"), gcTime: 0 });
  const data = query.data?.data;

  const attention: Card[] = data
    ? [
        { key: "expired", count: data.stock.expired.count, tone: "alert", tab: "articles", sample: data.stock.expired.sample },
        { key: "below_threshold", count: data.stock.belowThreshold.count, tone: "alert", tab: "articles", sample: data.stock.belowThreshold.sample },
        { key: "expiring_soon", count: data.stock.expiringSoon.count, tone: "warn", tab: "articles", sample: data.stock.expiringSoon.sample },
        { key: "overdue_invoices", count: data.finance.overdueInvoices, tone: "warn", tab: "finance" },
        { key: "missed_consumptions", count: data.stock.missedConsumptions, tone: "warn", tab: "recipes" },
      ]
    : [];
  const todo: Card[] = data
    ? [
        { key: "orders_to_receive", count: data.purchasing.ordersToReceive, tone: "todo", tab: "receipts" },
        { key: "requests_to_serve", count: data.purchasing.requestsToServe, tone: "todo", tab: "requests" },
      ]
    : [];
  const approvals: Card[] = data?.approvals
    ? [
        { key: "approve_orders", count: data.approvals.orders, tone: "todo", tab: "orders" },
        { key: "approve_requests", count: data.approvals.requests, tone: "todo", tab: "requests" },
        { key: "approve_counts", count: data.approvals.counts, tone: "todo", tab: "counts" },
        { key: "approve_invoices", count: data.approvals.invoices, tone: "todo", tab: "invoices" },
      ]
    : [];

  const renderCards = (cards: Card[]) => (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map((card) => (
        <button
          key={card.key}
          type="button"
          onClick={() => onOpen(card.tab)}
          className={`rounded-lg border p-3 text-left transition hover:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 ${card.count > 0 ? TONES[card.tone] : "border-slate-200 bg-white text-slate-500"}`}
        >
          <p className="text-2xl font-bold">{card.count}</p>
          <p className="text-xs font-medium">{t(`cards.${card.key}`)}</p>
          {card.count > 0 && card.sample && card.sample.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-[11px] opacity-90">
              {card.sample.map((entry) => <li key={entry.id} className="truncate">{entry.label}</li>)}
              {card.count > card.sample.length && <li>{t("and_more", { count: card.count - card.sample.length })}</li>}
            </ul>
          )}
        </button>
      ))}
    </div>
  );

  const allClear = !!data && [...attention, ...todo, ...approvals].every((card) => card.count === 0);

  return (
    <div className="space-y-5">
      <QueryState isLoading={query.isLoading} error={query.error} isEmpty={false} emptyLabel="" />
      {data && (
        <>
          {allClear && <p className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{t("all_clear")}</p>}
          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900">{t("attention")}</h2>
            {renderCards(attention)}
          </section>
          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900">{t("to_do")}</h2>
            {renderCards(todo)}
          </section>
          {data.approvals && (
            <section className="space-y-2">
              <h2 className="text-sm font-semibold text-slate-900">{t("approvals")}</h2>
              {renderCards(approvals)}
            </section>
          )}
        </>
      )}
    </div>
  );
}
