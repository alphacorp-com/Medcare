"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { BadgeCheck, FileText, IdCard, ImageIcon, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import { STAFF_CADRES_BY_CODE } from "@/lib/hr/cadres";
import { staffCardPayload } from "@/lib/hr/staff-card";
import { jsonInit } from "@/components/programs/form-bits";
import { IdentityPhoto, photoDataUrl } from "@/components/shared/identity-photo";
import { PDFPreviewModal } from "@/components/templates/PDFPreviewModal";
import type { StaffCardData } from "@/components/templates/StaffCardTemplate";
import { usePdfBranding } from "@/components/templates/usePdfBranding";
import { ContactDialog, ContractDialog, CredentialDialog, RemoveDocumentDialog, UploadDialog } from "./FileDialogs";
import { DeadlineBadge, FILE_KEYS, useDay, useFileError, type Contract, type Credential, type StaffDocument, type StaffFile } from "./shared";

type Open =
  | { kind: "contact" }
  | { kind: "contract"; contract: Contract | null }
  | { kind: "credential"; credential: Credential | null }
  | { kind: "upload" }
  | { kind: "remove"; document: StaffDocument };

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded border border-slate-200 bg-white shadow-sm">
      <header className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
        <h2 className="text-xs font-bold uppercase text-slate-600">{title}</h2>
        {action}
      </header>
      <div className="p-3 text-xs">{children}</div>
    </section>
  );
}
const Empty = ({ children }: { children: React.ReactNode }) => <p className="italic text-slate-400">{children}</p>;
const Item = ({ label, value }: { label: string; value: string | null }) => (
  <div><div className="text-[10px] uppercase text-slate-500">{label}</div><div className="text-slate-800">{value || "—"}</div></div>
);

// One staff file (docs/adr/0021). The buttons shown follow `file.rights`, computed by the
// server for this viewer; every route checks them again.
export function StaffFileView({ file }: { file: StaffFile }) {
  const t = useTranslations("staffFile");
  const day = useDay();
  const fileError = useFileError();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<Open | null>(null);
  const [cardData, setCardData] = useState<StaffCardData | null>(null);
  const [preparingCard, setPreparingCard] = useState(false);
  const { facility: pdfFacility, settings: pdfSettings } = usePdfBranding();
  const { staff, rights } = file;
  const deadlineOf = (id: string) => file.deadlines.find((deadline) => deadline.id === id);
  const refresh = () => { for (const key of [[FILE_KEYS.file, staff.id], [FILE_KEYS.me], [FILE_KEYS.list]]) queryClient.invalidateQueries({ queryKey: key }); };

  const change = useMutation({
    mutationFn: ({ url, init }: { url: string; init: RequestInit; message: string }) => apiFetch(url, init),
    onSuccess: (_result, { message }) => { toast.success(message); refresh(); },
    onError: (error) => toast.error(fileError(error)),
  });
  const base = `/api/v1/hr/staff-files/${staff.id}`;
  const remove = (path: string) => { if (window.confirm(t("confirm_delete"))) change.mutate({ url: `${base}/${path}`, init: { method: "DELETE" }, message: t("deleted") }); };
  const addButton = (label: string, target: Open) => (
    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setOpen(target)}><Plus className="mr-1 h-3 w-3" /> {label}</Button>
  );
  const iconButton = "text-slate-400 hover:text-blue-600 disabled:opacity-40";
  const cadreLabel = STAFF_CADRES_BY_CODE.get(staff.cadre)?.label ?? staff.cadre;

  // The card to print and hand to the person: identity, photo and a QR code of the file's
  // identifier. Without a photo, or when it cannot be loaded, the card is printed without it.
  const printCard = async () => {
    const qrText = staffCardPayload(staff.id);
    if (!qrText) return void toast.error(t("card_unavailable"));
    setPreparingCard(true);
    let photo: string | null = null;
    if (staff.photoVersion) {
      photo = await photoDataUrl(`${base}/photo?v=${staff.photoVersion}`).catch(() => null);
      if (!photo) toast.warning(t("card_photo_failed"));
    }
    const today = new Date().toISOString().slice(0, 10);
    const contract = file.contracts.find((c) => c.startDate <= today && (!c.endDate || c.endDate >= today));
    setCardData({ fullName: staff.fullName, role: contract?.position ?? cadreLabel, department: staff.departmentName, matricule: staff.matricule, qrText, photo });
    setPreparingCard(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <IdentityPhoto url={`${base}/photo`} version={staff.photoVersion} name={staff.fullName} editable={rights.manage} onChanged={refresh} />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-slate-900">{staff.fullName}</div>
          <div className="text-xs text-slate-500">
            {[cadreLabel, staff.departmentName, staff.leftAt ? t("left_on", { date: day(staff.leftAt) }) : null].filter(Boolean).join(" · ")}
          </div>
          {file.deadlines.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1.5">{file.deadlines.map((deadline) => <DeadlineBadge key={deadline.id} deadline={deadline} withLabel />)}</div>}
        </div>
        <Button size="sm" variant="outline" className="h-7 shrink-0 text-xs" disabled={preparingCard} onClick={() => void printCard()}><IdCard className="mr-1 h-3 w-3" /> {t("card")}</Button>
      </div>

      <Section title={t("section_contact")} action={rights.editContact && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setOpen({ kind: "contact" })}><Pencil className="mr-1 h-3 w-3" /> {t("edit")}</Button>}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Item label={t("matricule")} value={staff.matricule} />
          <Item label={t("hired_at")} value={staff.hiredAt ? day(staff.hiredAt) : null} />
          <Item label={t("phone")} value={staff.phone} />
          <Item label={t("emergency_contact")} value={[staff.emergencyContactName, staff.emergencyContactRelation].filter(Boolean).join(" — ") || null} />
          <Item label={t("contact_phone")} value={staff.emergencyContactPhone} />
        </div>
      </Section>

      <Section title={t("section_contracts")} action={rights.manage && addButton(t("add"), { kind: "contract", contract: null })}>
        {file.contracts.length === 0 ? <Empty>{t("no_contract")}</Empty> : (
          <ul className="divide-y divide-slate-100">
            {file.contracts.map((contract) => {
              const deadline = deadlineOf(contract.id);
              return (
                <li key={contract.id} className="flex flex-wrap items-start justify-between gap-2 py-1.5 first:pt-0 last:pb-0">
                  <div>
                    <div className="font-semibold text-slate-800">{contract.position} <span className="font-normal text-slate-500">· {t(`contract_${contract.kind}`)}</span></div>
                    <div className="text-slate-600">{contract.endDate ? t("period", { from: day(contract.startDate), to: day(contract.endDate) }) : t("since", { date: day(contract.startDate) })}{contract.reference && ` · ${contract.reference}`}</div>
                    {contract.notes && <div className="text-slate-500">{contract.notes}</div>}
                  </div>
                  <div className="flex items-center gap-2">
                    {deadline && <DeadlineBadge deadline={deadline} />}
                    {rights.manage && (
                      <>
                        <button type="button" className={iconButton} aria-label={t("edit")} onClick={() => setOpen({ kind: "contract", contract })}><Pencil className="h-3.5 w-3.5" /></button>
                        <button type="button" className={iconButton} aria-label={t("delete")} disabled={change.isPending} onClick={() => remove(`contracts/${contract.id}`)}><Trash2 className="h-3.5 w-3.5" /></button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section title={t("section_credentials")} action={rights.manage && addButton(t("add"), { kind: "credential", credential: null })}>
        {file.credentials.length === 0 ? <Empty>{t("no_credential")}</Empty> : (
          <ul className="divide-y divide-slate-100">
            {file.credentials.map((credential) => {
              const deadline = deadlineOf(credential.id);
              return (
                <li key={credential.id} className="flex flex-wrap items-start justify-between gap-2 py-1.5 first:pt-0 last:pb-0">
                  <div>
                    <div className="font-semibold text-slate-800">{credential.title} <span className="font-normal text-slate-500">· {t(`credential_${credential.kind}`)}</span></div>
                    <div className="text-slate-600">
                      {[credential.issuer, credential.reference && t("number", { value: credential.reference }), credential.issuedOn && t("issued", { date: day(credential.issuedOn) }), credential.expiresOn && t("valid_until", { date: day(credential.expiresOn) })].filter(Boolean).join(" · ") || "—"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {deadline && <DeadlineBadge deadline={deadline} />}
                    {credential.verifiedAt ? (
                      <span className="inline-flex items-center gap-1 rounded bg-green-100 px-1.5 py-0.5 text-[10px] font-semibold text-green-700" title={credential.verifiedByName ? t("verified_by", { name: credential.verifiedByName }) : undefined}><BadgeCheck className="h-3 w-3" /> {t("verified")}</span>
                    ) : rights.verify ? (
                      <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" disabled={change.isPending} onClick={() => change.mutate({ url: `${base}/credentials/${credential.id}`, init: jsonInit("PATCH", { action: "verify" }), message: t("verified_done") })}>{t("verify")}</Button>
                    ) : (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">{t("not_verified")}</span>
                    )}
                    {rights.manage && (
                      <>
                        <button type="button" className={iconButton} aria-label={t("edit")} onClick={() => setOpen({ kind: "credential", credential })}><Pencil className="h-3.5 w-3.5" /></button>
                        <button type="button" className={iconButton} aria-label={t("delete")} disabled={change.isPending} onClick={() => remove(`credentials/${credential.id}`)}><Trash2 className="h-3.5 w-3.5" /></button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section title={t("section_documents")} action={rights.manage && addButton(t("add"), { kind: "upload" })}>
        {file.documents.length === 0 ? <Empty>{t("no_document")}</Empty> : (
          <ul className="divide-y divide-slate-100">
            {file.documents.map((document) => (
              <li key={document.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0">
                <div className="flex min-w-0 items-start gap-2">
                  {document.mimeType === "application/pdf" ? <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /> : <ImageIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />}
                  <div className="min-w-0">
                    {document.removedAt ? (
                      <span className="text-slate-400 line-through">{document.title}</span>
                    ) : (
                      <a href={`${base}/documents/${document.id}/content`} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 hover:underline">{document.title}</a>
                    )}
                    <div className="text-[11px] text-slate-500">
                      {[t(`category_${document.category}`), `${Math.max(1, Math.round(document.sizeBytes / 1024))} Ko`, day(document.createdAt.slice(0, 10)), document.uploadedByName].filter(Boolean).join(" · ")}
                    </div>
                    {document.removedAt && <div className="text-[11px] text-slate-500">{t("removed_line", { name: document.removedByName ?? "—", reason: document.removeReason ?? "—" })}</div>}
                  </div>
                </div>
                {rights.manage && !document.removedAt && <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => setOpen({ kind: "remove", document })}>{t("remove")}</Button>}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {open?.kind === "contact" && <ContactDialog file={file} onClose={() => setOpen(null)} />}
      {open?.kind === "contract" && <ContractDialog staffId={staff.id} contract={open.contract} onClose={() => setOpen(null)} />}
      {open?.kind === "credential" && <CredentialDialog staffId={staff.id} credential={open.credential} onClose={() => setOpen(null)} />}
      {open?.kind === "upload" && <UploadDialog staffId={staff.id} onClose={() => setOpen(null)} />}
      {open?.kind === "remove" && <RemoveDocumentDialog staffId={staff.id} document={open.document} onClose={() => setOpen(null)} />}
      <PDFPreviewModal
        isOpen={cardData !== null} onClose={() => setCardData(null)}
        templateId="staff_card" data={cardData ?? undefined}
        fileName={`carte-personnel-${(staff.matricule ?? staff.id.slice(0, 8)).replace(/[^A-Za-z0-9-]/g, "_")}`}
        facility={pdfFacility} settings={pdfSettings}
      />
    </div>
  );
}
