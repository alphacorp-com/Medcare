"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  History,
  Stethoscope,
  Pill,
  Plus,
  User,
  Check,
  X,
  Eye,
  Paperclip,
  ClipboardList
} from "lucide-react";
import { SpecialtyForms } from "@/components/records/specialty-forms";
import { PatientDocuments } from "@/components/records/patient-documents";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { ScrollArea } from "@/components/ui/scroll-area";
import { StayDetail, StayExamRequest } from "../types";
import { ExamResultSheet, getValidatedResult } from "@/components/shared/exam-result-sheet";
import { AdministrationDialog, AdministrationHistory, LineAdministration, useAdministrationRights, type AdministrationTarget } from "./MedicationAdministrations";

interface StayTabsProps {
  stay: StayDetail;
  onPrescriptionOpen: () => void;
  onOrderOpen: () => void;
  onCompleteOrder: (orderId: string) => void;
  onCancelOrder: (orderId: string) => void;
  getDoctorName: (id: string) => string;
  // Reloads the stay after a dose or a specialty form was recorded or voided.
  onStayChanged: () => void;
}

const LAB_RADIO_TYPES = ["biology", "radiology"];

type TimelineEvent = { date: string; label: string; title?: string | null; description: string; author?: string; confidential?: boolean; hidden?: boolean; tone?: "danger" | "info" };

// Admission, every note written on the stay (consultation, complementary…), the
// hospitalisation and the discharge, oldest first.
function buildTimeline(stay: StayDetail, t: (key: string, values?: Record<string, string>) => string): TimelineEvent[] {
  const events: TimelineEvent[] = [
    { date: stay.admissionDate, label: t('timeline_admission'), description: stay.admissionReason || t('timeline_admission_default') },
    ...stay.medicalRecords.map((record) => ({
      date: record.createdAt,
      label: t(`timeline_record_${record.type === "consultation" || record.type === "complementary_note" ? record.type : "other"}`),
      title: record.title,
      description: record.contentHidden ? t('confidential_note_hidden') : record.content,
      confidential: record.isConfidential === true,
      hidden: record.contentHidden === true,
      author: stay.userNames?.[record.authorId],
      tone: "info" as const,
    })),
    ...(stay.specialtyForms ?? []).map((form) => ({
      date: form.createdAt,
      label: t('timeline_form'),
      title: form.templateName,
      description: t('timeline_form_hint'),
      author: stay.userNames?.[form.authorId],
      tone: "info" as const,
    })),
  ];
  if (stay.hospitalization?.hospitalizedAt) {
    events.push({
      date: stay.hospitalization.hospitalizedAt,
      label: t('timeline_hospitalization'),
      description: [stay.hospitalization.departmentName, stay.hospitalization.bedLabel].filter(Boolean).join(" — "),
    });
  }
  if (stay.dischargeDate) {
    events.push({ date: stay.dischargeDate, label: t('timeline_discharge'), description: stay.dischargeSummary || t('timeline_discharge_default'), tone: "danger" });
  }
  return events.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

export function StayTabs({ stay, onPrescriptionOpen, onOrderOpen, onCompleteOrder, onCancelOrder, getDoctorName, onStayChanged }: StayTabsProps) {
  const t = useTranslations('admissions');
  const tc = useTranslations('common');
  const tdoc = useTranslations('patientDocuments');
  const tform = useTranslations('specialtyForms');
  const [viewedOrder, setViewedOrder] = useState<StayExamRequest | null>(null);
  const [administrationTarget, setAdministrationTarget] = useState<AdministrationTarget | null>(null);
  const { canRecord, canVoid } = useAdministrationRights(stay);

  return (
    <div className="lg:col-span-9 flex flex-col bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <Tabs defaultValue="timeline" className="w-full flex-1 flex flex-col">
        <div className="px-3 md:px-4 pt-3 md:pt-4 border-b border-slate-100 bg-white shrink-0 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <TabsList className="h-10 w-full md:w-auto justify-start overflow-x-auto bg-slate-100/50 p-1 rounded-lg gap-1 border border-slate-200/50">
            <TabsTrigger 
              value="timeline" 
              className="data-[state=active]:bg-white data-[state=active]:shadow-sm border border-transparent data-[state=active]:border-slate-200/50 rounded-md h-full shrink-0 text-xs transition-all px-3 md:px-4 font-medium"
            >
              <History className="h-3.5 w-3.5 mr-2 opacity-70" /> {t('stay_timeline')}
            </TabsTrigger>
            <TabsTrigger 
              value="medications" 
              className="data-[state=active]:bg-white data-[state=active]:shadow-sm border border-transparent data-[state=active]:border-slate-200/50 rounded-md h-full shrink-0 text-xs transition-all px-3 md:px-4 font-medium"
            >
              <Pill className="h-3.5 w-3.5 mr-2 opacity-70" /> {t('meds_administered')}
            </TabsTrigger>
            <TabsTrigger 
              value="orders" 
              className="data-[state=active]:bg-white data-[state=active]:shadow-sm border border-transparent data-[state=active]:border-slate-200/50 rounded-md h-full shrink-0 text-xs transition-all px-3 md:px-4 font-medium"
            >
              <Stethoscope className="h-3.5 w-3.5 mr-2 opacity-70" /> {t('doctor_orders')}
            </TabsTrigger>
            <TabsTrigger
              value="forms"
              className="data-[state=active]:bg-white data-[state=active]:shadow-sm border border-transparent data-[state=active]:border-slate-200/50 rounded-md h-full shrink-0 text-xs transition-all px-3 md:px-4 font-medium"
            >
              <ClipboardList className="h-3.5 w-3.5 mr-2 opacity-70" /> {tform('tab')}
            </TabsTrigger>
            <TabsTrigger
              value="documents"
              className="data-[state=active]:bg-white data-[state=active]:shadow-sm border border-transparent data-[state=active]:border-slate-200/50 rounded-md h-full shrink-0 text-xs transition-all px-3 md:px-4 font-medium"
            >
              <Paperclip className="h-3.5 w-3.5 mr-2 opacity-70" /> {tdoc('tab')}
            </TabsTrigger>
          </TabsList>

          <div className="pb-3 md:pb-4">
            <TabsContent value="medications" className="m-0 border-none outline-none">
              <Button size="sm" variant="default" className="h-10 md:h-8 w-full md:w-auto text-xs md:text-[11px] px-4 rounded-lg bg-slate-900 hover:bg-slate-800 shadow-sm" onClick={onPrescriptionOpen}>
                <Plus className="h-3.5 w-3.5 mr-2" /> {t('new_prescription')}
              </Button>
            </TabsContent>
            <TabsContent value="orders" className="m-0 border-none outline-none">
              <Button size="sm" variant="default" className="h-10 md:h-8 w-full md:w-auto text-xs md:text-[11px] px-4 rounded-lg bg-slate-900 hover:bg-slate-800 shadow-sm" onClick={onOrderOpen}>
                <Plus className="h-3.5 w-3.5 mr-2" /> {t('new_order')}
              </Button>
            </TabsContent>
          </div>
        </div>
        
        <div className="flex-1 overflow-auto bg-white">
          <TabsContent value="timeline" className="m-0 border-none outline-none h-full">
            <ScrollArea className="h-full">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/50 text-[10px] text-slate-400 uppercase font-bold border-b border-slate-100">
                    <th className="px-6 py-4 w-40 tracking-wider">{tc('time')}</th>
                    <th className="px-6 py-4 w-48 tracking-wider">{t('event')}</th>
                    <th className="px-6 py-4 tracking-wider">{t('description_label')}</th>
                  </tr>
                </thead>
                <tbody className="text-xs divide-y divide-slate-50">
                  {buildTimeline(stay, t).map((event, index) => (
                    <tr key={index} className="hover:bg-slate-50/50 transition-colors align-top">
                      <td className="px-6 py-4 font-mono text-[10px] text-slate-400 whitespace-nowrap">{format(new Date(event.date), "MMM d, yyyy HH:mm")}</td>
                      <td className="px-6 py-4">
                        <span className={cn("font-bold", event.tone === "danger" ? "text-red-600" : event.tone === "info" ? "text-blue-700" : "text-slate-800")}>{event.label}</span>
                        {event.confidential && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">{t('confidential_note_badge')}</span>}
                        {event.author && <div className="text-[10px] text-slate-400 mt-0.5">{event.author}</div>}
                      </td>
                      <td className="px-6 py-4 text-slate-600 font-medium">
                        {event.title && <div className="font-semibold text-slate-800">{event.title}</div>}
                        <div className={cn("whitespace-pre-wrap line-clamp-4", event.hidden && "italic text-slate-400")}>{event.description}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollArea>
          </TabsContent>

          <TabsContent value="medications" className="m-0 border-none outline-none h-full">
            <ScrollArea className="h-full">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/50 text-[10px] text-slate-400 uppercase font-bold border-b border-slate-100">
                    <th className="px-6 py-4 w-40 tracking-wider">{tc('time')}</th>
                    <th className="px-6 py-4 tracking-wider">{t('medication_dose')}</th>
                    <th className="px-6 py-4 w-48 tracking-wider">{t('given_by')}</th>
                    <th className="px-6 py-4 w-32 tracking-wider">{tc('status')}</th>
                  </tr>
                </thead>
                <tbody className="text-xs divide-y divide-slate-50">
                  {stay.prescriptions.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-12 text-center text-slate-400 italic bg-slate-50/30">
                        <div className="flex flex-col items-center gap-2">
                          <Pill className="h-8 w-8 text-slate-200" />
                          <span className="text-[11px] uppercase tracking-widest font-semibold">{t('no_prescriptions')}</span>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    stay.prescriptions.map((rx) => (
                      <tr key={rx.id} className="hover:bg-slate-50/50 transition-colors group">
                        <td className="px-6 py-5 font-mono text-[10px] text-slate-400 group-hover:text-slate-600">{format(new Date(rx.prescribedAt), "MMM d, yyyy HH:mm")}</td>
                        <td className="px-6 py-5">
                          <div className="flex flex-col gap-2">
                            {rx.items?.map((item, idx) => (
                              <div key={idx} className="space-y-1">
                              <div className="flex items-center gap-2">
                                <div className="h-1.5 w-1.5 rounded-full bg-blue-400" />
                                <span className="font-bold text-slate-900">{item.drug}</span>
                                <span className="text-slate-400">—</span>
                                <span className="text-slate-600 font-medium">{item.dosage} {t('doses')}</span>
                                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-600 text-[10px] font-bold">{item.frequency} {t('per_day')}</span>
                                <span className="text-slate-400">/</span>
                                <span className="text-slate-600 font-medium">{t('during')} {item.duration} {t('days')}</span>
                              </div>
                              <LineAdministration stay={stay} target={{ prescription: rx, lineIndex: idx }} canRecord={canRecord} onRecord={setAdministrationTarget} />
                              </div>
                            ))}
                          </div>
                        </td>
                        <td className="px-6 py-5 text-slate-700 font-bold">
                          <div className="flex items-center gap-2">
                            <User className="h-3 w-3 text-slate-300" />
                            <span className="truncate max-w-[140px]">{getDoctorName(rx.prescriberId)}</span>
                          </div>
                        </td>
                        <td className="px-6 py-5">
                           <span className={cn(
                             "px-2.5 py-1 rounded-full text-[10px] uppercase font-bold tracking-tight", 
                             rx.status === 'dispensed' ? "bg-green-100 text-green-700 shadow-sm" : "bg-orange-50 text-orange-600"
                           )}>
                            {rx.status || "Pending"}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              <AdministrationHistory stay={stay} canVoid={canVoid} onChanged={onStayChanged} />
            </ScrollArea>
            {administrationTarget && (
              <AdministrationDialog stay={stay} target={administrationTarget} onClose={() => setAdministrationTarget(null)} onChanged={onStayChanged} />
            )}
          </TabsContent>

          <TabsContent value="forms" className="m-0 border-none outline-none h-full">
            <ScrollArea className="h-full">
              <div className="p-4">
                <SpecialtyForms stayId={stay.id} onChanged={onStayChanged} />
              </div>
            </ScrollArea>
          </TabsContent>

          <TabsContent value="documents" className="m-0 border-none outline-none h-full">
            <ScrollArea className="h-full">
              <PatientDocuments patientId={stay.patientId} stayId={stay.id} />
            </ScrollArea>
          </TabsContent>

          <TabsContent value="orders" className="m-0 border-none outline-none h-full">
            <ScrollArea className="h-full">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/50 text-[10px] text-slate-400 uppercase font-bold border-b border-slate-100">
                    <th className="px-6 py-4 w-40 tracking-wider">{tc('time')}</th>
                    <th className="px-6 py-4 w-40 tracking-wider">{t('order_type')}</th>
                    <th className="px-6 py-4 tracking-wider">{t('exam_label')}</th>
                    <th className="px-6 py-4 w-32 tracking-wider">{t('urgency')}</th>
                    <th className="px-6 py-4 w-32 tracking-wider">{tc('status')}</th>
                    <th className="px-6 py-4 w-28 tracking-wider">{tc('actions')}</th>
                  </tr>
                </thead>
                <tbody className="text-xs divide-y divide-slate-50">
                  {stay.examRequests?.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-12 text-center text-slate-400 italic bg-slate-50/30">
                        <div className="flex flex-col items-center gap-2">
                          <Stethoscope className="h-8 w-8 text-slate-200" />
                          <span className="text-[11px] uppercase tracking-widest font-semibold">{t('no_orders')}</span>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    stay.examRequests?.map((order) => {
                      const isMedicalAct = !LAB_RADIO_TYPES.includes(order.type);
                      const hasResult = getValidatedResult(order) !== null;
                      return (
                      <tr
                        key={order.id}
                        className={cn("hover:bg-slate-50/50 transition-colors group", hasResult && "cursor-pointer")}
                        onClick={hasResult ? () => setViewedOrder(order) : undefined}
                      >
                        <td className="px-6 py-5 font-mono text-[10px] text-slate-400 group-hover:text-slate-600">{format(new Date(order.requestedAt), "MMM d, yyyy HH:mm")}</td>
                        <td className="px-6 py-5">
                          <span className="px-3 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold text-[10px] uppercase tracking-tight">
                            {t(`order_type_${order.type}`)}
                          </span>
                        </td>
                        <td className="px-6 py-5">
                          <div className="font-bold text-slate-900">{order.examLabel}</div>
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5">{order.examCode}</div>
                        </td>
                        <td className="px-6 py-5">
                           <span className={cn(
                             "px-2.5 py-1 rounded-full text-[10px] uppercase font-bold tracking-tight shadow-sm",
                             order.urgency === 'stat' ? "bg-red-600 text-white" :
                             order.urgency === 'urgent' ? "bg-orange-100 text-orange-700" :
                             "bg-blue-100 text-blue-700"
                           )}>
                            {t(`urgency_${order.urgency}`)}
                          </span>
                        </td>
                        <td className="px-6 py-5">
                          <span className={cn(
                            "px-2.5 py-1 rounded-full text-[10px] uppercase font-bold tracking-tight",
                            order.status === 'completed' ? "bg-green-100 text-green-700" :
                            order.status === 'cancelled' ? "bg-slate-100 text-slate-400" :
                            order.status === 'in_progress' ? "bg-blue-100 text-blue-700" :
                            "bg-orange-50 text-orange-600"
                          )}>
                            {t(`exam_status_${order.status}`)}
                          </span>
                        </td>
                        <td className="px-6 py-5">
                          {isMedicalAct && order.status === 'requested' ? (
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 rounded-full bg-green-100 text-green-600 hover:bg-green-200"
                                onClick={() => onCompleteOrder(order.id)}
                                title={t('complete_order')}
                              >
                                <Check className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 rounded-full bg-red-100 text-red-600 hover:bg-red-200"
                                onClick={() => onCancelOrder(order.id)}
                                title={t('cancel_order')}
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ) : hasResult ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 rounded-full bg-blue-100 text-blue-600 hover:bg-blue-200"
                              onClick={(e) => {
                                e.stopPropagation();
                                setViewedOrder(order);
                              }}
                              title={t('view_result')}
                              aria-label={t('view_result')}
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </ScrollArea>
          </TabsContent>
        </div>
      </Tabs>

      <ExamResultSheet
        order={viewedOrder}
        onOpenChange={(open) => !open && setViewedOrder(null)}
        userNames={stay.userNames}
      />
    </div>
  );
}
