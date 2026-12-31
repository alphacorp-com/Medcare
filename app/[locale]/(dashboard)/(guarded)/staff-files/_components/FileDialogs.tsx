"use client";

import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, jsonInit, selectClass } from "@/components/programs/form-bits";
import { apiFetch } from "@/lib/api-client";
import { CONTRACT_KINDS, CREDENTIAL_KINDS, STAFF_DOCUMENT_CATEGORIES } from "@/lib/hr/staff-file";
import { ACCEPTED_DOCUMENT_TYPES, MAX_DOCUMENT_BYTES } from "@/lib/records/documents";
import { FILE_KEYS, useFileError, type Contract, type Credential, type StaffDocument, type StaffFile } from "./shared";

// The dialogs of a staff file. Each one saves, refreshes the file and the list, and closes.
// Every rule is checked again by the server.

function useSave(staffId: string, send: () => Promise<unknown>, message: string, onClose: () => void) {
  const fileError = useFileError();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: () => {
      toast.success(message);
      for (const key of [[FILE_KEYS.file, staffId], [FILE_KEYS.me], [FILE_KEYS.list]]) queryClient.invalidateQueries({ queryKey: key });
      onClose();
    },
    onError: (error) => toast.error(fileError(error)),
  });
}

function Shell({ title, children, onClose, onSave, disabled, saveLabel }: { title: string; children: React.ReactNode; onClose: () => void; onSave: () => void; disabled: boolean; saveLabel?: string }) {
  const t = useTranslations("staffFile");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>{t("close")}</Button>
          <Button size="sm" disabled={disabled} onClick={onSave}>{saveLabel ?? t("save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const inputClass = "h-8 text-xs";

export function ContactDialog({ file, onClose }: { file: StaffFile; onClose: () => void }) {
  const t = useTranslations("staffFile");
  const { staff } = file;
  const [form, setForm] = useState({
    phone: staff.phone ?? "", emergencyContactName: staff.emergencyContactName ?? "", emergencyContactPhone: staff.emergencyContactPhone ?? "",
    emergencyContactRelation: staff.emergencyContactRelation ?? "", matricule: staff.matricule ?? "",
  });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const save = useSave(staff.id, () => apiFetch(`/api/v1/hr/staff-files/${staff.id}`, jsonInit("PATCH", form)), t("saved"), onClose);

  return (
    <Shell title={t("edit_contact")} onClose={onClose} onSave={() => save.mutate()} disabled={save.isPending}>
      {file.rights.setMatricule && <Field label={t("matricule")}><Input value={form.matricule} maxLength={40} onChange={(e) => set({ matricule: e.target.value })} className={inputClass} /></Field>}
      <Field label={t("phone")}><Input type="tel" value={form.phone} maxLength={30} onChange={(e) => set({ phone: e.target.value })} className={inputClass} /></Field>
      <p className="text-[11px] font-semibold text-slate-700 sm:col-span-2">{t("emergency_contact")}</p>
      <Field label={t("contact_name")}><Input value={form.emergencyContactName} maxLength={150} onChange={(e) => set({ emergencyContactName: e.target.value })} className={inputClass} /></Field>
      <Field label={t("contact_relation")}><Input value={form.emergencyContactRelation} maxLength={60} onChange={(e) => set({ emergencyContactRelation: e.target.value })} className={inputClass} /></Field>
      <Field label={t("contact_phone")}><Input type="tel" value={form.emergencyContactPhone} maxLength={30} onChange={(e) => set({ emergencyContactPhone: e.target.value })} className={inputClass} /></Field>
    </Shell>
  );
}

export function ContractDialog({ staffId, contract, onClose }: { staffId: string; contract: Contract | null; onClose: () => void }) {
  const t = useTranslations("staffFile");
  const [form, setForm] = useState({
    kind: contract?.kind ?? "permanent", position: contract?.position ?? "", startDate: contract?.startDate ?? "", endDate: contract?.endDate ?? "",
    reference: contract?.reference ?? "", notes: contract?.notes ?? "",
  });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const url = `/api/v1/hr/staff-files/${staffId}/contracts${contract ? `/${contract.id}` : ""}`;
  const save = useSave(staffId, () => apiFetch(url, jsonInit(contract ? "PATCH" : "POST", form)), t("saved"), onClose);
  const valid = form.position.trim().length >= 2 && form.startDate !== "" && (form.endDate === "" || form.endDate >= form.startDate);

  return (
    <Shell title={contract ? t("edit_contract") : t("add_contract")} onClose={onClose} onSave={() => save.mutate()} disabled={!valid || save.isPending}>
      <Field label={t("contract_kind")}>
        <select value={form.kind} onChange={(e) => set({ kind: e.target.value })} className={selectClass}>
          {CONTRACT_KINDS.map((kind) => <option key={kind} value={kind}>{t(`contract_${kind}`)}</option>)}
        </select>
      </Field>
      <Field label={t("position")}><Input value={form.position} maxLength={120} onChange={(e) => set({ position: e.target.value })} className={inputClass} /></Field>
      <Field label={t("start_date")}><Input type="date" value={form.startDate} onChange={(e) => set({ startDate: e.target.value })} className={inputClass} /></Field>
      <Field label={t("end_date")}><Input type="date" value={form.endDate} min={form.startDate || undefined} onChange={(e) => set({ endDate: e.target.value })} className={inputClass} /></Field>
      <Field label={t("reference")} className="sm:col-span-2"><Input value={form.reference} maxLength={80} onChange={(e) => set({ reference: e.target.value })} className={inputClass} /></Field>
      <Field label={t("notes")} className="sm:col-span-2"><Input value={form.notes} maxLength={500} onChange={(e) => set({ notes: e.target.value })} className={inputClass} /></Field>
      <p className="text-[11px] text-slate-500 sm:col-span-2">{t("end_date_hint")}</p>
    </Shell>
  );
}

export function CredentialDialog({ staffId, credential, onClose }: { staffId: string; credential: Credential | null; onClose: () => void }) {
  const t = useTranslations("staffFile");
  const [form, setForm] = useState({
    kind: credential?.kind ?? "diploma", title: credential?.title ?? "", issuer: credential?.issuer ?? "", reference: credential?.reference ?? "",
    issuedOn: credential?.issuedOn ?? "", expiresOn: credential?.expiresOn ?? "",
  });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const url = `/api/v1/hr/staff-files/${staffId}/credentials${credential ? `/${credential.id}` : ""}`;
  const save = useSave(staffId, () => apiFetch(url, jsonInit(credential ? "PATCH" : "POST", form)), t("saved"), onClose);
  const valid = form.title.trim().length >= 2 && (form.issuedOn === "" || form.expiresOn === "" || form.expiresOn >= form.issuedOn);

  return (
    <Shell title={credential ? t("edit_credential") : t("add_credential")} onClose={onClose} onSave={() => save.mutate()} disabled={!valid || save.isPending}>
      <Field label={t("credential_kind")}>
        <select value={form.kind} onChange={(e) => set({ kind: e.target.value })} className={selectClass}>
          {CREDENTIAL_KINDS.map((kind) => <option key={kind} value={kind}>{t(`credential_${kind}`)}</option>)}
        </select>
      </Field>
      <Field label={t("credential_title")}><Input value={form.title} maxLength={150} onChange={(e) => set({ title: e.target.value })} className={inputClass} /></Field>
      <Field label={t("issuer")}><Input value={form.issuer} maxLength={150} onChange={(e) => set({ issuer: e.target.value })} className={inputClass} /></Field>
      <Field label={t("credential_reference")}><Input value={form.reference} maxLength={80} onChange={(e) => set({ reference: e.target.value })} className={inputClass} /></Field>
      <Field label={t("issued_on")}><Input type="date" value={form.issuedOn} onChange={(e) => set({ issuedOn: e.target.value })} className={inputClass} /></Field>
      <Field label={t("expires_on_label")}><Input type="date" value={form.expiresOn} min={form.issuedOn || undefined} onChange={(e) => set({ expiresOn: e.target.value })} className={inputClass} /></Field>
      {credential?.verifiedAt && <p className="text-[11px] text-amber-700 sm:col-span-2">{t("edit_clears_verification")}</p>}
    </Shell>
  );
}

export function UploadDialog({ staffId, onClose }: { staffId: string; onClose: () => void }) {
  const t = useTranslations("staffFile");
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>("contract");
  const tooLarge = file !== null && file.size > MAX_DOCUMENT_BYTES;
  const save = useSave(staffId, () => {
    const body = new FormData();
    if (file) body.set("file", file);
    body.set("title", title);
    body.set("category", category);
    return apiFetch(`/api/v1/hr/staff-files/${staffId}/documents`, { method: "POST", body });
  }, t("document_added"), onClose);
  const pick = (picked: File | null) => {
    setFile(picked);
    // The file's name, without its extension, as a first title.
    if (picked && !title.trim()) setTitle(picked.name.replace(/\.[^.]*$/, "").slice(0, 150));
  };

  return (
    <Shell title={t("add_document")} onClose={onClose} onSave={() => save.mutate()} disabled={!file || tooLarge || title.trim().length < 2 || save.isPending}>
      <div className="sm:col-span-2">
        <input ref={fileInput} type="file" accept={ACCEPTED_DOCUMENT_TYPES.join(",")} className="hidden" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
        <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => fileInput.current?.click()}>{t("choose_file")}</Button>
        <span className="ml-2 text-xs text-slate-600">{file?.name}</span>
        <p className={`mt-1 text-[11px] ${tooLarge ? "text-red-600" : "text-slate-500"}`}>{t("file_rules")}</p>
      </div>
      <Field label={t("document_title")}><Input value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} className={inputClass} /></Field>
      <Field label={t("document_category")}>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className={selectClass}>
          {STAFF_DOCUMENT_CATEGORIES.map((option) => <option key={option} value={option}>{t(`category_${option}`)}</option>)}
        </select>
      </Field>
    </Shell>
  );
}

export function RemoveDocumentDialog({ staffId, document, onClose }: { staffId: string; document: StaffDocument; onClose: () => void }) {
  const t = useTranslations("staffFile");
  const [reason, setReason] = useState("");
  const save = useSave(staffId, () => apiFetch(`/api/v1/hr/staff-files/${staffId}/documents/${document.id}`, jsonInit("PATCH", { reason })), t("document_removed"), onClose);
  return (
    <Shell title={t("remove_document")} onClose={onClose} onSave={() => save.mutate()} disabled={reason.trim().length < 3 || save.isPending} saveLabel={t("remove")}>
      <p className="text-xs text-slate-700 sm:col-span-2">{document.title}</p>
      <Field label={t("remove_reason")} className="sm:col-span-2"><Input value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)} className={inputClass} /></Field>
      <p className="text-[11px] text-slate-500 sm:col-span-2">{t("remove_hint")}</p>
    </Shell>
  );
}
