"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { Camera, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { GS } from "@/lib/logistics/barcode";

// A field a barcode or QR code reader types into, with the camera as a second way in. Shared
// by Logistics (article barcodes) and the reception desk (patient cards): it only hands the
// raw text to `onScan`, each caller decides what the text means.

// A reader in "keyboard" mode types the GS1 separator as Ctrl+] (or a GroupSeparator key): the
// browser would drop it from the input, so it is put back by hand.
export function keepGroupSeparator(event: KeyboardEvent<HTMLInputElement>, value: string, setValue: (v: string) => void) {
  if (event.key === "GroupSeparator" || (event.ctrlKey && (event.key === "]" || event.code === "BracketRight"))) {
    event.preventDefault();
    setValue(value + GS);
    return true;
  }
  return false;
}

// Field a reader types into (then Enter), plus the camera where the browser can read barcodes.
// `label` says what to scan here ("Scan a code", "Scan a patient card"…).
export function ScanField({ onScan, disabled, label }: { onScan: (raw: string) => void; disabled?: boolean; label: string }) {
  const t = useTranslations("scan");
  const [value, setValue] = useState("");
  const [camera, setCamera] = useState(false);
  return (
    <div className="flex gap-2">
      <div className="relative flex-1">
        <ScanLine className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-slate-400" />
        <Input
          aria-label={label}
          placeholder={label}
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
  const t = useTranslations("scan");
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
