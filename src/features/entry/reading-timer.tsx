"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Pause, Play, Square } from "lucide-react";
import { toast } from "sonner";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog";

function formatClock(ms: number) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

export function ReadingTimer({
  entryId,
  progress,
}: {
  entryId: string;
  progress?: number | null;
}) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [open, setOpen] = useState(false);
  const [pages, setPages] = useState("20");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const startedAt = useRef<number>(0);
  const base = useRef<number>(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  function start() {
    startedAt.current = Date.now();
    setRunning(true);
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => {
      setElapsed(base.current + (Date.now() - startedAt.current));
    }, 1000);
  }

  function pause() {
    base.current += Date.now() - startedAt.current;
    setElapsed(base.current);
    setRunning(false);
    if (timer.current) clearInterval(timer.current);
  }

  function finish() {
    pause();
    setOpen(true);
  }

  function reset() {
    base.current = 0;
    setElapsed(0);
    setRunning(false);
    if (timer.current) clearInterval(timer.current);
  }

  const minutes = Math.max(1, Math.round(elapsed / 60000));

  async function save() {
    setBusy(true);
    try {
      const from = progress ?? 0;
      await apiFetch(`/api/entries/${entryId}/logs`, {
        method: "POST",
        ...jsonBody({
          kind: "read_session",
          durationMin: minutes,
          progressFrom: from,
          progressTo: from + Number(pages || 0),
          content: note || undefined,
        }),
      });
      toast.success(`已记录 ${minutes} 分钟阅读`);
      setOpen(false);
      setNote("");
      reset();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "记录失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-line bg-surface/50 p-4">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <BookOpen className="size-3.5" /> 阅读计时器
        </p>
        <span className="font-mono text-lg tabular-nums text-ink">{formatClock(elapsed)}</span>
      </div>
      <div className="mt-3 flex gap-1.5">
        {!running ? (
          <Button size="sm" variant="subtle" onClick={start} className="flex-1">
            <Play className="size-3" /> {elapsed ? "继续" : "开始"}
          </Button>
        ) : (
          <Button size="sm" variant="subtle" onClick={pause} className="flex-1">
            <Pause className="size-3" /> 暂停
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={finish} disabled={!elapsed}>
          <Square className="size-3" /> 结束
        </Button>
      </div>

      <Dialog open={open} onOpenChange={(value) => (value ? setOpen(true) : (setOpen(false), reset()))}>
        <DialogContent title="本次阅读" description={`计时 ${minutes} 分钟，记录一下读了多少。`}>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>阅读页数</Label>
              <Input type="number" min={0} value={pages} onChange={(event) => setPages(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>结束页码</Label>
              <p className="flex h-9 items-center font-mono text-sm text-muted">
                {(progress ?? 0) + Number(pages || 0)} 页
              </p>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>笔记 / 摘抄（可选）</Label>
            <Input value={note} onChange={(event) => setNote(event.target.value)} placeholder="读到了什么？" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => (setOpen(false), reset())}>
              放弃
            </Button>
            <Button onClick={save} disabled={busy}>
              {busy ? "保存中…" : "保存记录"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
