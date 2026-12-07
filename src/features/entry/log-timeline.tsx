"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, MessageSquare, Play, Repeat, Trash2, Plus, Clock } from "lucide-react";
import { toast } from "sonner";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { formatDate } from "@/lib/utils";
import { isBookType } from "@/lib/media";
import type { LogEntry, MediaType } from "@/db/schema";

const KIND_META: Record<string, { label: string; icon: React.ReactNode }> = {
  watch: { label: "观看", icon: <Play className="size-3" /> },
  episode_watch: { label: "看了一集", icon: <Play className="size-3" /> },
  read_session: { label: "阅读", icon: <BookOpen className="size-3" /> },
  status_change: { label: "状态变更", icon: <Repeat className="size-3" /> },
  note: { label: "笔记", icon: <MessageSquare className="size-3" /> },
};

export function LogTimeline({
  entryId,
  logs,
  type,
}: {
  entryId: string;
  logs: LogEntry[];
  type: MediaType;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [kind, setKind] = useState<"note" | "watch" | "read_session">(
    isBookType(type) ? "read_session" : "watch",
  );
  const [content, setContent] = useState("");
  const [duration, setDuration] = useState("");
  const [progress, setProgress] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  async function submit() {
    setBusy("create");
    try {
      await apiFetch(`/api/entries/${entryId}/logs`, {
        method: "POST",
        ...jsonBody({
          kind,
          content: content || undefined,
          durationMin: duration ? Number(duration) : null,
          progressTo: progress ? Number(progress) : null,
          occurredAt: date ? new Date(`${date}T12:00:00`).toISOString() : undefined,
        }),
      });
      toast.success("已记录");
      setOpen(false);
      setContent("");
      setDuration("");
      setProgress("");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "记录失败");
    } finally {
      setBusy(null);
    }
  }

  async function remove(id: string) {
    setBusy(id);
    try {
      await apiFetch(`/api/logs/${id}`, { method: "DELETE" });
      toast.success("已删除日志");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <p className="eyebrow">LOG</p>
          <h2 className="display mt-1 text-2xl">记录时间线</h2>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline">
              <Plus className="size-3.5" /> 添加记录
            </Button>
          </DialogTrigger>
          <DialogContent title="添加一条记录" description="观看、阅读或随手记下一点什么。">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>类型</Label>
                <Select
                  value={kind}
                  onChange={(value) => setKind(value as typeof kind)}
                  aria-label="记录类型"
                  options={[
                    { value: "watch", label: "观看" },
                    { value: "read_session", label: "阅读" },
                    { value: "note", label: "笔记" },
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <Label>日期</Label>
                <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>时长（分钟）</Label>
                <Input
                  type="number"
                  min={0}
                  value={duration}
                  onChange={(event) => setDuration(event.target.value)}
                  placeholder="可选"
                />
              </div>
              <div className="space-y-1.5">
                <Label>进度</Label>
                <Input
                  type="number"
                  min={0}
                  value={progress}
                  onChange={(event) => setProgress(event.target.value)}
                  placeholder={isBookType(type) ? "读到第几页" : "已看到第几集"}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>内容</Label>
              <Textarea
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder="今天看到了什么？"
                className="min-h-24"
              />
            </div>
            <div className="flex justify-end">
              <Button onClick={submit} disabled={busy === "create" || (!content && !duration && !progress)}>
                {busy === "create" ? "保存中…" : "保存"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {logs.length === 0 ? (
        <p className="mt-5 rounded-xl border border-dashed border-line px-5 py-10 text-center text-sm text-muted">
          还没有记录。每看完一集、读完一章，都会在这里留下痕迹。
        </p>
      ) : (
        <div
          className="mt-6 max-h-[420px] overflow-y-auto overscroll-contain pr-2"
          tabIndex={0}
          aria-label="记录时间线，可滚动查看"
        >
          <ol className="relative space-y-0 border-l border-line pl-5">
            {logs.map((log) => {
            const meta = (log.meta ?? {}) as { season?: number; episode?: number };
            const label = KIND_META[log.kind]?.label ?? log.kind;
            return (
              <li key={log.id} className="group relative pb-5 last:pb-0">
                <span className="absolute -left-[26px] top-1 grid size-[13px] place-items-center rounded-full border border-line bg-bg text-muted">
                  <span className="size-1 rounded-full bg-[var(--section)]" />
                </span>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <span className="inline-flex items-center gap-1 text-ink-soft">
                        {KIND_META[log.kind]?.icon}
                        {label}
                      </span>
                      {meta.season && meta.episode ? (
                        <span className="font-mono">
                          S{String(meta.season).padStart(2, "0")}E{String(meta.episode).padStart(2, "0")}
                        </span>
                      ) : null}
                      <span className="font-mono tabular-nums">{formatDate(log.occurredAt)}</span>
                      {log.durationMin ? (
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="size-2.5" />
                          {log.durationMin} 分
                        </span>
                      ) : null}
                      {log.progressTo ? <span className="tabular-nums">→ {log.progressTo}</span> : null}
                    </div>
                    {log.content ? (
                      <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-ink-soft">
                        {log.content}
                      </p>
                    ) : null}
                  </div>
                  <button
                    onClick={() => remove(log.id)}
                    disabled={busy === log.id}
                    className="shrink-0 rounded p-1 text-muted/0 transition-colors group-hover:text-muted hover:!text-rose-400"
                    aria-label="删除日志"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </li>
            );
          })}
          </ol>
        </div>
      )}
    </div>
  );
}
