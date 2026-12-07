"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Loader2, ScanBarcode } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

/**
 * ISBN barcode scanner (mobile). Uses the camera through ZXing, which is
 * dynamically imported so the main bundle stays small. Requires HTTPS or
 * localhost, like any getUserMedia-based API.
 */
export function IsbnScanner({ onDetected }: { onDetected: (isbn: string) => void }) {
  const [open, setOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState("将书背面的条形码放入框内");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);

  const stop = useCallback(() => {
    controlsRef.current?.stop();
    controlsRef.current = null;
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStarting(true);
    setError(null);

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("当前环境不支持摄像头（需要 HTTPS 或 localhost）");
        }
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const reader = new BrowserMultiFormatReader();
        if (!videoRef.current) throw new Error("视频元素未就绪");

        const controls = await reader.decodeFromVideoDevice(undefined, videoRef.current, (result) => {
          if (!result || cancelled) return;
          const digits = result.getText().replace(/[^0-9Xx]/g, "");
          if (digits.length === 10 || digits.length === 13) {
            setHint(`识别到 ISBN ${digits}`);
            stop();
            setOpen(false);
            onDetected(digits);
          }
        });
        if (cancelled) controls.stop();
        else controlsRef.current = controls;
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "无法启动摄像头");
      } finally {
        setStarting(false);
      }
    })();

    return () => {
      cancelled = true;
      stop();
    };
  }, [open, onDetected, stop]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) stop();
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline" aria-label="扫码录入 ISBN">
          <ScanBarcode className="size-3.5" />
          <span className="hidden sm:inline">扫码</span>
        </Button>
      </DialogTrigger>
      <DialogContent title="扫描 ISBN" description={hint} className="max-w-md">
        <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-line bg-black">
          <video ref={videoRef} className="size-full object-cover" muted playsInline />
          <div className="pointer-events-none absolute inset-x-10 top-1/2 h-0.5 -translate-y-1/2 bg-[var(--accent)]/80 shadow-[0_0_12px_var(--accent)]" />
          <div className="pointer-events-none absolute inset-6 rounded-lg border border-dashed border-white/30" />
          {starting ? (
            <div className="absolute inset-0 grid place-items-center bg-black/50 text-xs text-white/80">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="size-4 animate-spin" /> 正在启动摄像头…
              </span>
            </div>
          ) : null}
        </div>
        {error ? (
          <p className="text-xs text-rose-400">
            {error}
            <br />
            <span className="text-muted">也可以直接在上方输入框粘贴 ISBN。</span>
          </p>
        ) : (
          <p className="flex items-center gap-1.5 text-[11px] text-muted">
            <Camera className="size-3" />
            摄像头仅用于本次识别，不会上传任何画面。
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
