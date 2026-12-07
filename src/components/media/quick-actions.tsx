"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Heart, Plus } from "lucide-react";
import { toast } from "sonner";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { isBookType } from "@/lib/media";
import type { MediaType } from "@/db/schema";

export function FavoriteButton({
  entryId,
  favorite,
  className,
}: {
  entryId: string;
  favorite: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState(favorite);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    const next = !value;
    setValue(next);
    setBusy(true);
    try {
      await apiFetch(`/api/entries/${entryId}`, { method: "PATCH", ...jsonBody({ favorite: next }) });
      router.refresh();
    } catch (error) {
      setValue(!next);
      toast.error(error instanceof Error ? error.message : "操作失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      onClick={toggle}
      disabled={busy}
      aria-label={value ? "取消收藏" : "收藏"}
      className={cn(
        "grid size-8 place-items-center rounded-full border border-line bg-surface/80 backdrop-blur transition-colors hover:border-line-strong",
        value ? "text-rose-400" : "text-muted hover:text-ink",
        className,
      )}
    >
      <Heart className={cn("size-3.5", value && "fill-current")} />
    </button>
  );
}

export function EpisodePlusButton({
  entryId,
  type,
  progress,
  progressTotal,
  className,
  label = "+1 集",
  fallbackTotal,
}: {
  entryId: string;
  type: MediaType;
  progress?: number | null;
  progressTotal?: number | null;
  className?: string;
  label?: string;
  fallbackTotal?: number | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const total = progressTotal ?? fallbackTotal ?? null;

  async function add() {
    setBusy(true);
    try {
      await apiFetch(`/api/entries/${entryId}/logs`, {
        method: "POST",
        ...jsonBody({ kind: "episode_watch" }),
      });
      const next = Math.min((progress ?? 0) + 1, total ?? Number.MAX_SAFE_INTEGER);
      toast.success(`已记录第 ${next} ${isBookType(type) ? "页" : "集"}`);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "记录失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      onClick={add}
      disabled={busy}
      className={cn(
        "inline-flex h-8 items-center gap-1 rounded-full border border-line bg-surface/80 px-2.5 text-[11px] font-medium backdrop-blur transition-colors hover:border-line-strong disabled:opacity-50",
        className,
      )}
    >
      <Plus className="size-3" />
      {busy ? "…" : label}
    </button>
  );
}

export function ReadSessionButton({
  entryId,
  progress,
  progressTotal,
  className,
}: {
  entryId: string;
  progress?: number | null;
  progressTotal?: number | null;
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pages, setPages] = useState("20");
  const [minutes, setMinutes] = useState("30");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    try {
      const from = progress ?? 0;
      const to = from + Number(pages || 0);
      await apiFetch(`/api/entries/${entryId}/logs`, {
        method: "POST",
        ...jsonBody({
          kind: "read_session",
          progressFrom: from,
          progressTo: to,
          durationMin: Number(minutes) || null,
          content: note || undefined,
        }),
      });
      toast.success(`已记录阅读：第 ${to} 页`);
      setOpen(false);
      setNote("");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "记录失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          className={cn(
            "inline-flex h-8 items-center gap-1 rounded-full border border-line bg-surface/80 px-2.5 text-[11px] font-medium backdrop-blur transition-colors hover:border-line-strong",
            className,
          )}
        >
          <Plus className="size-3" />
          记录阅读
        </button>
      </DialogTrigger>
      <DialogContent title="记录本次阅读" description={`当前读到第 ${progress ?? 0} 页`}>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>阅读页数</Label>
            <Input type="number" min={1} value={pages} onChange={(event) => setPages(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>时长（分钟）</Label>
            <Input type="number" min={0} value={minutes} onChange={(event) => setMinutes(event.target.value)} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>笔记 / 摘抄（可选）</Label>
          <Input value={note} onChange={(event) => setNote(event.target.value)} placeholder="这一段写了什么？" />
        </div>
        <div className="flex items-center justify-between text-xs text-muted">
          <span>
            阅读后将记录到第 {Number(progress ?? 0) + Number(pages || 0)} 页
            {progressTotal ? ` / 共 ${progressTotal} 页` : ""}
          </span>
          <Button onClick={submit} disabled={busy}>
            {busy ? "记录中…" : "保存记录"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
