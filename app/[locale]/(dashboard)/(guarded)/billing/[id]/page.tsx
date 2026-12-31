"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { format } from "date-fns";
import { Link } from "@/i18n/routing";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ArrowLeft, Loader2, CreditCard, Printer, ShieldCheck } from "lucide-react";
import { RecordPaymentDialog } from "./_components/RecordPaymentDialog";
import { WaivePaymentDialog } from "./_components/WaivePaymentDialog";
import { InvoiceCoveragePanel } from "./_components/InvoiceCoveragePanel";
import { OverpaymentPanel } from "./_components/OverpaymentPanel";
import { InvoiceDetail, Payment } from "../types";
import { PDFPreviewModal } from "@/components/templates/PDFPreviewModal";
import { usePdfBranding } from "@/components/templates/usePdfBranding";
import type { PdfInvoiceData, PdfReceiptData } from "@/components/templates/types";

export default function InvoiceDetailPage() {
  const t = useTranslations("billing");
  const tcov = useTranslations("coverage.invoice");
  const params = useParams();
  const id = params.id as string;

  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [isWaiveOpen, setIsWaiveOpen] = useState(false);
  const [isInvoicePreviewOpen, setIsInvoicePreviewOpen] = useState(false);
  const [receiptPreview, setReceiptPreview] = useState<Payment | null>(null);
  const { facility: pdfFacility, settings: pdfSettings } = usePdfBranding();

  const fetchInvoice = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/billing/${id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to load invoice");
      setInvoice(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load invoice");
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    (async () => {
      await fetchInvoice();
    })();
  }, [fetchInvoice]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
      </div>
    );
  }

  if (error || !invoice) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-red-500 text-sm">{error || t("invoice_not_found")}</div>
      </div>
    );
  }

  const subtotal = Number(invoice.subtotal);
  const insuranceAmount = Number(invoice.insuranceAmount);
  const exemptionAmount = Number(invoice.exemptionAmount);
  const rejectedToPatient = Number(invoice.insurerRejectedToPatient);
  const patientAmount = Number(invoice.patientAmount);
  const paidAmount = Number(invoice.paidAmount);
  const outstanding = Math.max(0, patientAmount - paidAmount);
  const refundDue = Math.max(0, paidAmount - patientAmount);
  const hasInsuranceDiscount = insuranceAmount > 0 || exemptionAmount > 0;
  const canPay = invoice.status !== "paid" && invoice.status !== "cancelled" && outstanding > 0;

  // No patient: a direct pharmacy sale to an anonymous customer.
  const customerName = invoice.patient ? `${invoice.patient.firstName} ${invoice.patient.lastName}` : t("walk_in_customer");
  const customerIpp = invoice.patient?.ipp ?? "—";

  const pdfInvoiceData: PdfInvoiceData = {
    number: invoice.id.slice(0, 8).toUpperCase(),
    date: format(new Date(invoice.createdAt), "PPP"),
    patientName: customerName,
    patientIpp: customerIpp,
    status: t(invoice.status),
    items: invoice.lines.map((line) => ({
      description: line.description,
      quantity: Number(line.quantity),
      amount: Number(line.amount),
    })),
    subtotal,
    total: subtotal,
    insuranceAmount,
    payerName: invoice.coverage ? `${invoice.coverage.policy.agreement.payer.name} (${invoice.coverage.policy.memberNumber})` : undefined,
    exemptionAmount,
    rejectedToPatient,
    patientAmount,
    paidAmount,
    refundDue,
  };

  const buildReceiptData = (payment: Payment): PdfReceiptData => ({
    receiptNumber: payment.id.slice(0, 8).toUpperCase(),
    date: format(new Date(payment.initiatedAt), "PPP"),
    patientName: customerName,
    patientIpp: customerIpp,
    invoiceNumber: invoice.id.slice(0, 8).toUpperCase(),
    method: t(`method_${payment.method}`),
    amount: Number(payment.amount),
    currency: payment.currency,
    // The balance shown is the invoice's current outstanding balance, not a historical
    // snapshot as of this specific payment — payments aren't stored with a running total.
    balanceAfter: outstanding,
    isPaidInFull: invoice.status === "paid",
  });

  const statusBadgeClass = cn(
    "px-2.5 py-0.5 text-[10px] rounded-full uppercase font-bold tracking-wider ring-1",
    invoice.status === "paid" ? "bg-green-100 text-green-700 ring-green-200" :
    invoice.status === "partially_paid" ? "bg-yellow-100 text-yellow-700 ring-yellow-200" :
    invoice.status === "cancelled" ? "bg-slate-100 text-slate-500 ring-slate-200" :
    "bg-blue-100 text-blue-700 ring-blue-200"
  );

  return (
    <div className="flex flex-col h-full space-y-4">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between shrink-0 bg-white p-3 md:p-4 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex items-start md:items-center gap-3 md:gap-4 min-w-0">
          <Link href="/billing" className="p-2 hover:bg-slate-100 rounded-lg border border-transparent hover:border-slate-200 text-slate-500 transition-all active:scale-95">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2 md:gap-3">
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                {customerName}
              </h1>
              <span className={statusBadgeClass}>{t(invoice.status)}</span>
            </div>
            <div className="text-xs text-slate-500 mt-1 flex items-center gap-x-3 gap-y-1 flex-wrap">
              {invoice.patient && (
                <>
                  <span className="font-mono">IPP: {invoice.patient.ipp}</span>
                  <span className="hidden md:inline text-slate-300">|</span>
                </>
              )}
              <span>{invoice.stay ? `${t("stay")}: ${invoice.stay.stayNumber}` : t("outpatient")}</span>
              <span className="hidden md:inline text-slate-300">|</span>
              <span>{format(new Date(invoice.createdAt), "PPP")}</span>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 md:flex">
          <Button variant="outline" size="sm" className="h-10 md:h-8 w-full md:w-auto text-xs" onClick={() => setIsInvoicePreviewOpen(true)}>
            <Printer className="h-3.5 w-3.5 mr-2" /> {t("print_invoice")}
          </Button>
          {canPay && (
            <Button size="sm" className="h-10 md:h-8 w-full md:w-auto text-xs bg-blue-600 hover:bg-blue-700" onClick={() => setIsPaymentOpen(true)}>
              <CreditCard className="h-3.5 w-3.5 mr-2" /> {t("record_payment")}
            </Button>
          )}
          {canPay && (
            <Button variant="outline" size="sm" className="h-10 md:h-8 w-full md:w-auto text-xs text-amber-700 border-amber-200 hover:bg-amber-50" onClick={() => setIsWaiveOpen(true)}>
              <ShieldCheck className="h-3.5 w-3.5 mr-2" /> {t("waive_payment")}
            </Button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white rounded border border-slate-200 shadow-sm overflow-hidden">
            <div className="bg-slate-50 border-b border-slate-200 px-4 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-widest">
              {t("line_items")}
            </div>
            <table className="w-full text-left">
              <thead>
                <tr className="text-[10px] text-slate-500 uppercase font-bold border-b border-slate-200">
                  <th className="px-4 py-2">{t("description")}</th>
                  <th className="px-4 py-2 text-right">{t("quantity")}</th>
                  <th className="px-4 py-2 text-right">{t("unit_price")}</th>
                  <th className="px-4 py-2 text-right">{t("total")}</th>
                  <th className="px-4 py-2 text-right">{tcov("free_care")}</th>
                  <th className="px-4 py-2 text-right">{tcov("payer_share")}</th>
                  <th className="px-4 py-2 text-right">{tcov("patient_share")}</th>
                </tr>
              </thead>
              <tbody className="text-xs divide-y divide-slate-100">
                {invoice.lines.map((line) => (
                  <tr key={line.id}>
                    <td className="px-4 py-2 text-slate-800">{line.description}</td>
                    <td className="px-4 py-2 text-right font-mono">{Number(line.quantity)}</td>
                    <td className="px-4 py-2 text-right font-mono">{Number(line.unitPrice).toLocaleString()}</td>
                    <td className="px-4 py-2 text-right font-mono font-semibold">{Number(line.amount).toLocaleString()}</td>
                    <td className="px-4 py-2 text-right font-mono text-emerald-700" title={line.exemptionProgram?.name}>{Number(line.exemptionAmount) ? Number(line.exemptionAmount).toLocaleString() : "—"}</td>
                    <td className="px-4 py-2 text-right font-mono text-blue-700">{Number(line.payerAmount) ? Number(line.payerAmount).toLocaleString() : "—"}</td>
                    <td className="px-4 py-2 text-right font-mono">{Math.max(0, Number(line.amount) - Number(line.payerAmount) - Number(line.exemptionAmount)).toLocaleString()}</td>
                  </tr>
                ))}
                {invoice.lines.length === 0 && (
                  <tr>
                    <td colSpan={7} className="text-center py-6 text-slate-400 italic text-xs">{t("no_lines")}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="bg-white rounded border border-slate-200 shadow-sm overflow-hidden">
            <div className="bg-slate-50 border-b border-slate-200 px-4 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-widest">
              {t("payment_history")}
            </div>
            <div className="divide-y divide-slate-100">
              {invoice.payments.map((payment) => (
                <div key={payment.id} className="px-4 py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-slate-800">{t(`method_${payment.method}`)}</div>
                    <div className="text-slate-400 text-[10px] mt-0.5">
                      {format(new Date(payment.initiatedAt), "PPP p")}
                      {payment.providerReference && <span className="ml-2 font-mono">{payment.providerReference}</span>}
                    </div>
                    {payment.failureReason && <div className="text-red-500 text-[10px] mt-0.5">{payment.failureReason}</div>}
                  </div>
                  <div className="text-right flex items-center gap-2">
                    <div>
                      <div className="font-mono font-semibold">{Number(payment.amount).toLocaleString()} {payment.currency}</div>
                      <span
                        className={cn(
                          "px-1.5 py-0.5 rounded text-[9px] uppercase font-bold",
                          payment.status === "successful" ? "bg-green-100 text-green-700" :
                          payment.status === "failed" ? "bg-red-100 text-red-700" :
                          payment.status === "cancelled" ? "bg-slate-100 text-slate-500" :
                          "bg-yellow-100 text-yellow-700"
                        )}
                      >
                        {t(`payment_status_${payment.status}`)}
                      </span>
                    </div>
                    {payment.status === "successful" && (
                      <button
                        onClick={() => setReceiptPreview(payment)}
                        className="text-slate-300 hover:text-blue-600 transition-colors"
                        title={t("print_receipt")}
                      >
                        <Printer className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {invoice.payments.length === 0 && (
                <div className="text-center py-6 text-slate-400 italic text-xs">{t("no_payments")}</div>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <InvoiceCoveragePanel key={`${invoice.coverageId}-${invoice.authorizationId}-${invoice.coverageStatus}`} invoice={invoice} onSaved={fetchInvoice} />
          <div className="bg-white rounded border border-slate-200 shadow-sm p-4 space-y-2">
            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2">{t("summary")}</div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-500">{t("subtotal")}</span>
              <span className="font-mono text-slate-800">{subtotal.toLocaleString()} {invoice.currency}</span>
            </div>
            {exemptionAmount > 0 && (
              <div className="flex justify-between text-xs">
                <span className="text-slate-500">{tcov("free_care")}</span>
                <span className="font-mono text-emerald-700">{exemptionAmount.toLocaleString()} {invoice.currency}</span>
              </div>
            )}
            <div className="flex justify-between text-xs">
              <span className="text-slate-500">{invoice.coverage ? `${t("insurance_amount")} — ${invoice.coverage.policy.agreement.payer.name}` : t("insurance_amount")}</span>
              <span className="font-mono text-slate-800">{insuranceAmount.toLocaleString()} {invoice.currency}</span>
            </div>
            {rejectedToPatient > 0 && (
              <div className="flex justify-between text-xs">
                <span className="text-slate-500">{tcov("rejected_to_patient")}</span>
                <span className="font-mono text-red-700">+ {rejectedToPatient.toLocaleString()} {invoice.currency}</span>
              </div>
            )}
            <div className="text-[10px]">
              <span className={hasInsuranceDiscount ? "text-green-600 font-semibold" : "text-slate-400 italic"}>
                {hasInsuranceDiscount ? t("insurance_discount_applied") : t("no_insurance_discount")}
              </span>
            </div>
            <div className="flex justify-between text-xs pt-2 border-t border-slate-100">
              <span className="text-slate-500">{t("patient_amount")}</span>
              <span className="font-mono text-slate-800">{patientAmount.toLocaleString()} {invoice.currency}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-500">{t("paid")}</span>
              <span className="font-mono text-green-700">{paidAmount.toLocaleString()} {invoice.currency}</span>
            </div>
            {refundDue > 0 ? (
              <div className="flex justify-between text-sm font-bold pt-2 border-t border-green-200 bg-green-50 -mx-4 px-4 py-2">
                <span className="text-green-800">{t("refund_due")}</span>
                <span className="text-green-800">{refundDue.toLocaleString()} {invoice.currency}</span>
              </div>
            ) : (
              <div className="flex justify-between text-sm font-bold pt-2 border-t border-slate-200">
                <span className="text-slate-900">{t("outstanding_balance")}</span>
                <span className="text-blue-700">{outstanding.toLocaleString()} {invoice.currency}</span>
              </div>
            )}
          </div>
          <OverpaymentPanel invoice={invoice} onSaved={fetchInvoice} />
          {invoice.notes && (
            <div className="bg-white rounded border border-slate-200 shadow-sm p-4">
              <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2">{t("notes")}</div>
              <p className="text-xs text-slate-600 whitespace-pre-wrap">{invoice.notes}</p>
            </div>
          )}
        </div>
      </div>

      <RecordPaymentDialog
        key={`${invoice.id}-${isPaymentOpen}`}
        open={isPaymentOpen}
        onOpenChange={setIsPaymentOpen}
        invoiceId={invoice.id}
        outstanding={outstanding}
        currency={invoice.currency}
        onSaved={fetchInvoice}
      />
      <WaivePaymentDialog open={isWaiveOpen} onOpenChange={setIsWaiveOpen} invoiceId={invoice.id} onSaved={fetchInvoice} />

      <PDFPreviewModal
        isOpen={isInvoicePreviewOpen}
        onClose={() => setIsInvoicePreviewOpen(false)}
        templateId="invoices"
        data={{ invoice: pdfInvoiceData }}
        facility={pdfFacility}
        settings={pdfSettings}
      />
      <PDFPreviewModal
        isOpen={Boolean(receiptPreview)}
        onClose={() => setReceiptPreview(null)}
        templateId="receipts"
        data={receiptPreview ? buildReceiptData(receiptPreview) : undefined}
        facility={pdfFacility}
        settings={pdfSettings}
      />
    </div>
  );
}
