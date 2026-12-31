"use client";

import { useState, Suspense } from "react";
import { useUrlTab } from "@/hooks/use-url-tab";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import type { PagedResponse } from "@/lib/pagination";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { DEFAULT_PAGE_SIZE, PaginationBar } from "@/components/shared/pagination-bar";
import { useAppStore } from "@/lib/store/useAppStore";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { useRouter } from "@/i18n/routing";
import { Search, FileClock, Banknote, CheckCircle2, Receipt, Landmark } from "lucide-react";
import { FeeScheduleTab } from "./_components/FeeScheduleTab";
import { ClaimsTab } from "./_components/ClaimsTab";
import { InvoiceListItem, BillingInvoiceStatus } from "./types";

// "overpaid": patient paid beyond their share — to refund or move to another invoice.
const FILTERS: (BillingInvoiceStatus | "all" | "overpaid")[] = ["all", "pending_payment", "partially_paid", "paid", "overpaid"];

type InvoiceListResponse = PagedResponse<InvoiceListItem, Partial<Record<BillingInvoiceStatus | "overpaid", number>>> & {
  outstandingBalance: number;
};

function BillingPageContent() {
  const [billingTab, setBillingTab] = useUrlTab(["invoices", "claims", "fee_schedule"] as const, "invoices");
  const t = useTranslations("billing");
  const tc = useTranslations("common");
  const tcov = useTranslations("coverage.claims");
  const hasModule = useAppStore((state) => state.hasModule);
  const router = useRouter();

  const [filter, setFilter] = useState<BillingInvoiceStatus | "all" | "overpaid">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  // The server is queried when typing pauses, not on every keystroke.
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  const invoicesQuery = useQuery({
    queryKey: ["billing", "invoices", { filter, search: debouncedSearch, page, pageSize }],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (filter !== "all") params.set("status", filter);
      if (debouncedSearch) params.set("search", debouncedSearch);
      return apiFetch<InvoiceListResponse>(`/api/v1/billing?${params}`);
    },
    enabled: hasModule("MODULE_BILLING"),
    placeholderData: keepPreviousData,
  });
  const invoices = invoicesQuery.data?.data ?? [];
  const isLoading = invoicesQuery.isPending;

  const changeFilter = (next: BillingInvoiceStatus | "all" | "overpaid") => {
    setFilter(next);
    setPage(1);
  };

  if (!hasModule("MODULE_BILLING")) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-center p-8 bg-white border border-slate-200 rounded-lg max-w-md shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">{tc("restricted_access")}</h2>
          <p className="mt-2 text-sm text-slate-500">{t("module_desc")}</p>
          <p className="mt-4 text-xs font-medium text-blue-600 bg-blue-50 p-3 rounded border border-blue-100">
            {tc("contact_admin")}
          </p>
        </div>
      </div>
    );
  }

  // Tenant-wide figures from the server, independent of the current filter and page.
  const count = (s: BillingInvoiceStatus) => invoicesQuery.data?.counts?.[s] ?? 0;
  const totalOutstanding = invoicesQuery.data?.outstandingBalance ?? 0;

  const statusBadgeClass = (status: BillingInvoiceStatus) =>
    cn(
      "px-2 py-0.5 rounded text-[10px] uppercase font-bold",
      status === "paid" ? "bg-green-100 text-green-700" :
      status === "partially_paid" ? "bg-yellow-100 text-yellow-700" :
      status === "cancelled" ? "bg-slate-100 text-slate-500" :
      "bg-blue-100 text-blue-700"
    );

  return (
    <div className="flex flex-col h-full space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between shrink-0 bg-white p-4 rounded border border-slate-200 shadow-sm">
        <div className="mb-3 sm:mb-0">
          <h1 className="text-lg font-bold text-slate-800">{t("title")}</h1>
          <p className="text-xs text-slate-500 mt-1">{t("description")}</p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-4 shrink-0">
        <div className="bg-white p-4 rounded border border-slate-200 shadow-sm flex items-end justify-between cursor-pointer hover:border-blue-300" onClick={() => changeFilter("pending_payment")}>
          <div>
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">{t("pending_payment")}</div>
            <div className="text-3xl font-bold text-slate-900">{count("pending_payment")}</div>
          </div>
          <FileClock className="h-8 w-8 text-slate-200" />
        </div>
        <div className="bg-white p-4 rounded border border-slate-200 shadow-sm flex items-end justify-between cursor-pointer hover:border-blue-300" onClick={() => changeFilter("partially_paid")}>
          <div>
            <div className="text-xs font-semibold text-yellow-600 uppercase tracking-wider mb-1">{t("partially_paid")}</div>
            <div className="text-3xl font-bold text-yellow-600">{count("partially_paid")}</div>
          </div>
          <Banknote className="h-8 w-8 text-yellow-100" />
        </div>
        <div className="bg-white p-4 rounded border border-slate-200 shadow-sm flex items-end justify-between cursor-pointer hover:border-blue-300" onClick={() => changeFilter("paid")}>
          <div>
            <div className="text-xs font-semibold text-green-600 uppercase tracking-wider mb-1">{t("paid")}</div>
            <div className="text-3xl font-bold text-green-600">{count("paid")}</div>
          </div>
          <CheckCircle2 className="h-8 w-8 text-green-100" />
        </div>
        <div className="bg-white p-4 rounded border border-slate-200 shadow-sm flex items-end justify-between">
          <div>
            <div className="text-xs font-semibold text-blue-800 uppercase tracking-wider mb-1">{t("outstanding_balance")}</div>
            <div className="text-2xl font-bold text-blue-700">{totalOutstanding.toLocaleString()} <span className="text-xs">XAF</span></div>
          </div>
          <Receipt className="h-8 w-8 text-blue-100" />
        </div>
      </div>

      <Tabs value={billingTab} onValueChange={(v) => setBillingTab(v as typeof billingTab)} className="flex-1 flex flex-col overflow-hidden">
        <TabsList className="bg-white border border-slate-200 shadow-sm h-auto p-1 w-fit shrink-0 flex-wrap">
          <TabsTrigger value="invoices" className="text-xs data-[state=active]:bg-blue-50 data-[state=active]:text-blue-700">
            {t("invoices")}
          </TabsTrigger>
          <TabsTrigger value="claims" className="text-xs data-[state=active]:bg-blue-50 data-[state=active]:text-blue-700">
            <Landmark className="h-3.5 w-3.5 mr-1.5" /> {tcov("tab")}
          </TabsTrigger>
          <TabsTrigger value="fee_schedule" className="text-xs data-[state=active]:bg-blue-50 data-[state=active]:text-blue-700">
            {t("fee_schedule")}
          </TabsTrigger>
        </TabsList>

        <div className="flex-1 overflow-hidden mt-4 flex flex-col">
          <TabsContent value="invoices" className="m-0 flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 flex flex-col bg-white rounded border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-2 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <Input
                    type="search"
                    placeholder={tc("search")}
                    value={search}
                    onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                    className="pl-8 h-8 text-xs bg-white border-slate-200 focus:border-blue-400 w-full"
                  />
                </div>
                <div className="flex flex-wrap bg-slate-200/50 p-1 rounded-md mt-2 sm:mt-0 sm:ml-4">
                  {FILTERS.map((s) => (
                    <button
                      key={s}
                      onClick={() => changeFilter(s)}
                      className={cn(
                        "px-3 py-1 rounded text-[10px] font-semibold transition-colors",
                        filter === s ? "bg-white shadow-sm text-slate-800" : "text-slate-500 hover:text-slate-800"
                      )}
                    >
                      {s === "all" ? tc("all") : t(s)}
                      {s === "overpaid" && (invoicesQuery.data?.counts?.overpaid ?? 0) > 0 ? ` (${invoicesQuery.data?.counts?.overpaid})` : ""}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-auto">
                <div className="overflow-x-auto">
                  <table className="sm:min-w-[760px] w-full text-left">
                    <thead>
                      <tr className="border-b border-slate-200/60 bg-slate-50/50 text-[10px] uppercase tracking-widest text-slate-500 font-semibold">
                        <th className="p-4 font-semibold w-48">{tc("patient")}</th>
                        <th className="p-4 font-semibold w-32">{t("stay")}</th>
                        <th className="p-4 font-semibold w-32">{tc("date")}</th>
                        <th className="p-4 font-semibold text-right w-32">{t("total")}</th>
                        <th className="p-4 font-semibold text-right w-32">{t("paid")}</th>
                        <th className="p-4 font-semibold w-40">{tc("status")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100/80">
                      {invoices.map((invoice) => (
                        <tr
                          key={invoice.id}
                          className="hover:bg-slate-50/50 transition-colors cursor-pointer"
                          onClick={() => router.push(`/billing/${invoice.id}`)}
                        >
                          <td className="p-4 font-medium text-slate-900">
                            <div className="flex items-center gap-2 text-sm">
                              <span>{invoice.patientName ?? t("walk_in_customer")}</span>
                            </div>
                            {invoice.ipp && <div className="text-xs text-slate-500 font-mono mt-0.5">{invoice.ipp}</div>}
                          </td>
                          <td className="p-4 font-mono text-xs text-slate-600">{invoice.stayNumber || t("outpatient")}</td>
                          <td className="p-4 text-sm text-slate-500">{format(new Date(invoice.createdAt), "MMM dd, yyyy")}</td>
                          <td className="p-4 text-right font-mono text-sm text-slate-700">{invoice.subtotal.toLocaleString()}</td>
                          <td className="p-4 text-right font-mono text-sm text-green-700">{invoice.paidAmount.toLocaleString()}</td>
                          <td className="p-4">
                            <span className={statusBadgeClass(invoice.status)}>{t(invoice.status)}</span>
                          </td>
                        </tr>
                      ))}
                      {!isLoading && invoices.length === 0 && (
                        <tr>
                          <td colSpan={6} className="text-center py-8 text-slate-500 text-sm">{tc("no_data")}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              <PaginationBar
                page={page}
                pageSize={pageSize}
                total={invoicesQuery.data?.total ?? 0}
                onPageChange={setPage}
                onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
              />
            </div>
          </TabsContent>

          <TabsContent value="claims" className="m-0 flex-1 flex flex-col overflow-hidden">
            <ClaimsTab />
          </TabsContent>

          <TabsContent value="fee_schedule" className="m-0 flex-1 flex flex-col overflow-hidden">
            <FeeScheduleTab />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}

// The active tab lives in the URL (?tab=, see useUrlTab), which needs a Suspense boundary.
export default function BillingPage() {
  return (
    <Suspense fallback={null}>
      <BillingPageContent />
    </Suspense>
  );
}
