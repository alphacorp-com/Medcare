"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Camera, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import { useAppStore } from "@/lib/store/useAppStore";
import { GS, describeRaw, parseScan, type Scan } from "@/lib/logistics/barcode";
import type { Article } from "./ArticleForm";
import { useLogisticsError } from "./query-state";

export type BarcodeMatch = {
  id: string;
  code: string;
  item: { id: string; name: string; unit: string | null; isActive: boolean };
  packaging: { id: string; name: string; unitsPerPackage: number } | null;
};
type Packaging = { id: string; name: string; unitsPerPackage: number; isActive: boolean };

const JSON_HEADERS = { "Content-Type": "application/json" };
const selectClass = "flex h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs";

// A reader in "keyboard" mode types the GS1 separator as Ctrl+] (or a GroupSeparator key): the
// browser would drop it from the input, so it is put back by hand.
function keepGroupSeparator(event: KeyboardEvent<HTMLInputElement>, value: string, setValue: (v: string) => void) {
  if (event.key === "GroupSeparator" || (event.ctrlKey && (event.key === "]" || event.code === "BracketRight"))) {
    event.preventDefault();
    setValue(value + GS);
    return true;
  }
  return false;
}

// Field a reader types into (then Enter), plus the camera where the browser can read barcodes.
export function ScanField({ onScan, disabled }: { onScan: (raw: string) => void; disabled?: boolean }) {
  const t = useTranslations("logistics.scan");
  const [value, setValue] = useState("");
  const [camera, setCamera] = useState(false);
  return (
    <div className="flex gap-2">
      <div className="relative flex-1">
        <ScanLine className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-slate-400" />
        <Input
          aria-label={t("field")}
          placeholder={t("field")}
          className="pl-8"
          value={value}
          disabled={disabled}
          autoComplete="off"
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (keepGroupSeparator(e, value, setValue)) return;
            if (e.key === "Enter") {
              e.preventDefault();
              if (value.trim()) onScan(value);
              setValue("");
            }
          }}
        />
      </div>
      <Button type="button" variant="outline" size="icon" className="h-9 w-9 shrink-0" aria-label={t("camera")} disabled={disabled} onClick={() => setCamera(true)}>
        <Camera className="h-4 w-4" />
      </Button>
      <Dialog open={camera} onOpenChange={setCamera}>
        <DialogContent className="sm:max-w-md">
          {camera && <CameraReader onRead={(raw) => { setCamera(false); onScan(raw); }} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorClass = { new (options: { formats: string[] }): Detector; getSupportedFormats: () => Promise<string[]> };
const WANTED_FORMATS = ["data_matrix", "ean_13", "ean_8", "upc_a", "upc_e", "code_128", "itf", "qr_code"];

// Reads with the device's camera through the browser's BarcodeDetector (Chrome on Android, among
// others). Where the browser has none, says so: a USB/Bluetooth reader works everywhere.
function CameraReader({ onRead }: { onRead: (raw: string) => void }) {
  const t = useTranslations("logistics.scan");
  const video = useRef<HTMLVideoElement>(null);
  // Rendered only in the browser (a dialog opened by a click): the check can run at the first render.
  const [state, setState] = useState<"starting" | "reading" | "unsupported" | "denied">(() =>
    (globalThis as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector && typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function" ? "starting" : "unsupported"
  );
  // The latest callback, without restarting the camera when the parent renders again.
  const onReadRef = useRef(onRead);
  useEffect(() => { onReadRef.current = onRead; }, [onRead]);
  useEffect(() => {
    const Barcode = (globalThis as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
    if (!Barcode || typeof navigator.mediaDevices?.getUserMedia !== "function") return;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    (async () => {
      try {
        const formats = (await Barcode.getSupportedFormats()).filter((f) => WANTED_FORMATS.includes(f));
        if (formats.length === 0) return setState("unsupported");
        const detector = new Barcode({ formats });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        setState("reading");
        const tick = async () => {
          if (stopped || !video.current) return;
          const found = await detector.detect(video.current).catch(() => []);
          if (found[0]?.rawValue) return onReadRef.current(found[0].rawValue);
          timer = setTimeout(tick, 250);
        };
        tick();
      } catch {
        if (!stopped) setState("denied");
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);
  return (
    <div className="space-y-2">
      <DialogHeader><DialogTitle>{t("camera")}</DialogTitle></DialogHeader>
      {state === "unsupported" && <p className="text-xs text-amber-700">{t("camera_unsupported")}</p>}
      {state === "denied" && <p className="text-xs text-red-700">{t("camera_denied")}</p>}
      {(state === "starting" || state === "reading") && (
        <>
          <video ref={video} className="aspect-video w-full rounded bg-black object-cover" muted playsInline />
          <p className="text-xs text-slate-500">{t("camera_hint")}</p>
        </>
      )}
    </div>
  );
}

// Turns a scan into an article: known code → onMatch; unknown code → whoever may update articles
// ties it to one (then onMatch), the others are told it is unknown. (UI only: the route checks the right.)
export function useScanHandler({ onMatch }: { onMatch: (match: BarcodeMatch, scan: Scan) => void }) {
  const t = useTranslations("logistics.scan");
  const canLearn = useAppStore((state) => state.hasPermission)("MODULE_LOGISTICS", "update");
  const message = useLogisticsError();
  const [unknown, setUnknown] = useState<Scan | null>(null);
  const handle = async (raw: string) => {
    try {
      const { data } = await apiFetch<{ data: { scan: Scan; match: BarcodeMatch | null } }>(`/api/v1/logistics/barcodes/lookup?code=${encodeURIComponent(raw)}`);
      if (data.scan.checkLot) toast.warning(t("check_lot"));
      if (!data.match) {
        if (canLearn) setUnknown(data.scan);
        else toast.error(t("unknown_code", { code: data.scan.code }));
        return;
      }
      if (!data.match.item.isActive) return toast.error(t("inactive_article", { name: data.match.item.name }));
      onMatch(data.match, data.scan);
    } catch (error) {
      toast.error(message(error));
    }
  };
  const dialog = (
    <Dialog open={Boolean(unknown)} onOpenChange={(open) => { if (!open) setUnknown(null); }}>
      <DialogContent className="sm:max-w-sm">
        {unknown && <LearnCode scan={unknown} onDone={(match) => { const scan = unknown; setUnknown(null); onMatch(match, scan); }} />}
      </DialogContent>
    </Dialog>
  );
  return { handle, dialog };
}

export function PackagingChoice({ itemId, value, onChange }: { itemId: string; value: string; onChange: (id: string) => void }) {
  const t = useTranslations("logistics.lines");
  const query = useQuery({
    queryKey: ["logistics", "packagings", itemId],
    queryFn: () => apiFetch<{ data: Packaging[] }>(`/api/v1/logistics/articles/${itemId}/packagings`),
    enabled: Boolean(itemId),
  });
  const packagings = (query.data?.data ?? []).filter((p) => p.isActive);
  if (!itemId || packagings.length === 0) return null;
  return (
    <select aria-label={t("packaging")} className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t("stock_unit")}</option>
      {packagings.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.unitsPerPackage})</option>)}
    </select>
  );
}

function LearnCode({ scan, onDone }: { scan: Scan; onDone: (match: BarcodeMatch) => void }) {
  const t = useTranslations("logistics.scan");
  const message = useLogisticsError();
  const queryClient = useQueryClient();
  // Same list and cache as the lines' article choice.
  const articles = useQuery({ queryKey: ["logistics", "article-options"], queryFn: () => apiFetch<{ data: Article[] }>("/api/v1/logistics/articles?page=1&pageSize=200&search=") }).data?.data ?? [];
  const [itemId, setItemId] = useState("");
  const [packagingId, setPackagingId] = useState("");
  const save = useMutation({
    mutationFn: () => apiFetch<{ data: BarcodeMatch }>("/api/v1/logistics/barcodes", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ itemId, packagingId: packagingId || null, code: scan.code }) }),
    onSuccess: async ({ data }) => {
      await queryClient.invalidateQueries({ queryKey: ["logistics", "barcodes", itemId] });
      toast.success(t("learnt"));
      onDone(data);
    },
    onError: (error) => toast.error(message(error)),
  });
  // stopPropagation: React carries submit through the portal to the form this dialog opens from (receipt, order).
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); save.mutate(); }}>
      <DialogHeader><DialogTitle>{t("learn_title")}</DialogTitle></DialogHeader>
      <p className="text-xs text-slate-600">{t("learn_help", { code: scan.code })}</p>
      <select aria-label={t("learn_article")} className={selectClass} value={itemId} onChange={(e) => { setItemId(e.target.value); setPackagingId(""); }} required>
        <option value="">{t("learn_article")}</option>
        {articles.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <PackagingChoice itemId={itemId} value={packagingId} onChange={setPackagingId} />
      <Button type="submit" className="w-full" disabled={!itemId || save.isPending}>{t("learn_save")}</Button>
    </form>
  );
}

// Shows exactly what a reader sends: a reader set for another keyboard layout, or one that drops
// the GS1 separators, is seen at once.
export function ReaderTest() {
  const t = useTranslations("logistics.scan");
  const [value, setValue] = useState("");
  const [last, setLast] = useState<string | null>(null);
  const scan = last === null ? null : parseScan(last);
  return (
    <div className="space-y-3">
      <DialogHeader><DialogTitle>{t("test_title")}</DialogTitle></DialogHeader>
      <p className="text-xs text-slate-600">{t("test_help")}</p>
      <Input
        aria-label={t("field")}
        placeholder={t("field")}
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (keepGroupSeparator(e, value, setValue)) return;
          if (e.key === "Enter") { e.preventDefault(); setLast(value); setValue(""); }
        }}
      />
      {last !== null && (
        <dl className="space-y-1 rounded border border-slate-200 p-2 text-xs">
          <div><dt className="inline font-medium">{t("test_raw")} : </dt><dd className="inline break-all font-mono">{describeRaw(last)}</dd></div>
          <div><dt className="inline font-medium">{t("test_kind")} : </dt><dd className="inline">{scan ? t(`kinds.${scan.kind}`) : t("test_unreadable")}</dd></div>
          {scan && <div><dt className="inline font-medium">{t("test_code")} : </dt><dd className="inline font-mono">{scan.code}</dd></div>}
          {scan?.lot && <div><dt className="inline font-medium">{t("test_lot")} : </dt><dd className="inline font-mono">{scan.lot}</dd></div>}
          {scan?.expiry && <div><dt className="inline font-medium">{t("test_expiry")} : </dt><dd className="inline">{scan.expiry}</dd></div>}
          {scan?.checkLot && <p className="text-amber-700">{t("check_lot")}</p>}
          {scan?.kind === "internal" && /^\d+$/.test(scan.code) && <p className="text-amber-700">{t("test_digits_hint")}</p>}
          {/[&é"'(§è!çà]/.test(last) && <p className="text-amber-700">{t("test_layout_hint")}</p>}
        </dl>
      )}
    </div>
  );
}
