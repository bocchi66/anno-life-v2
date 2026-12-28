"use client";

import { useMemo, useState } from "react";
import { CalendarDays, Check, Inbox, ListChecks, Repeat, Sparkles } from "lucide-react";
import { EmptyState } from "@/components/ui/skeleton";
import { DEFAULT_TASK_CATEGORIES, resolveTagStyle, type TaskCategoryOption } from "@/lib/task-categories";
import { cn, todayISO } from "@/lib/utils";
import {
  PRIORITY_META,
  addDaysYmd,
  formatRecurrenceLabel,
  formatTaskDateSpan,
  formatTimeRange,
  getTaskDateSpan,
  type TaskItem,
} from "./types";

type BucketKey = "today" | "upcoming" | "inbox" | "open" | "done";

const BUCKETS: Array<{ key: BucketKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: "today", label: "今日", icon: Sparkles },
  { key: "upcoming", label: "接下来 7 天", icon: CalendarDays },
  { key: "inbox", label: "收件箱", icon: Inbox },
  { key: "open", label: "全部未完成", icon: ListChecks },
  { key: "done", label: "已完成", icon: Check },
];

export function ListView({
  tasks,
  categories = DEFAULT_TASK_CATEGORIES,
  onSelectTask,
  onToggleDone,
  onContextMenuTask,
}: {
  tasks: TaskItem[];
  categories?: TaskCategoryOption[];
  onSelectTask: (task: TaskItem) => void;
  onToggleDone: (task: TaskItem) => void;
  onContextMenuTask?: (event: React.MouseEvent, task: TaskItem) => void;
}) {
  const today = todayISO();
  const next7 = addDaysYmd(today, 7);
  const [bucket, setBucket] = useState<BucketKey>("open");

  const counts = useMemo(() => {
    let todayCount = 0;
    let upcomingCount = 0;
    let inboxCount = 0;
    let openCount = 0;
    let doneCount = 0;
    for (const t of tasks) {
      if (t.status === "done") {
        doneCount += 1;
        continue;
      }
      if (t.status === "cancelled") continue;
      openCount += 1;
      const span = getTaskDateSpan(t);
      if (!span) inboxCount += 1;
      else {
        if (span.start <= today) todayCount += 1;
        if (span.end >= today && span.start <= next7) upcomingCount += 1;
      }
    }
    return { today: todayCount, upcoming: upcomingCount, inbox: inboxCount, open: openCount, done: doneCount };
  }, [next7, tasks, today]);

  const filtered = useMemo(() => {
    return tasks.filter((t) => {
      if (bucket === "done") return t.status === "done";
      if (t.status === "done" || t.status === "cancelled") return false;
      const span = getTaskDateSpan(t);
      if (bucket === "today") return Boolean(span && span.start <= today);
      if (bucket === "upcoming") return Boolean(span && span.end >= today && span.start <= next7);
      if (bucket === "inbox") return !span;
      return true;
    });
  }, [bucket, next7, tasks, today]);

  return (
    <div className="grid gap-6 lg:grid-cols-[210px_1fr]">
      <aside className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
        {BUCKETS.map((item) => {
          const active = bucket === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setBucket(item.key)}
              className={cn(
                "flex shrink-0 items-center gap-2.5 rounded-xl border px-3 py-2 text-sm transition-colors",
                active
                  ? "border-line-strong bg-surface font-medium text-ink shadow-sm"
                  : "border-transparent text-muted hover:bg-surface-2/60 hover:text-ink",
              )}
            >
              <item.icon className={cn("size-4 shrink-0", active && "text-[var(--accent)]")} />
              <span className="flex-1 text-left">{item.label}</span>
              <span className="font-mono text-xs tabular-nums text-muted">{counts[item.key]}</span>
            </button>
          );
        })}
      </aside>

      <div>
        {filtered.length === 0 ? (
          <EmptyState
            icon={<ListChecks className="size-8" />}
            title="这个清单是空的"
            description="在上方快速输入一条待办，或切换到其他分类查看。"
          />
        ) : (
          <div className="surface-card divide-y divide-line overflow-hidden">
            {filtered.map((task) => {
              const done = task.status === "done";
              const span = getTaskDateSpan(task);
              const dateLabel = formatTaskDateSpan(task);
              const overdue = !done && Boolean(span && span.end < today);
              const timeStr = formatTimeRange(task);
              const recLabel = formatRecurrenceLabel(task.recurrenceRule);
              const subTotal = task.subtasks.length;
              const subDone = task.subtasks.filter((s) => s.completed).length;

              return (
                <div
                  key={task.id}
                  onClick={() => onSelectTask(task)}
                  onContextMenu={(e) => onContextMenuTask?.(e, task)}
                  className="group flex cursor-pointer items-center gap-3.5 px-4 py-3 transition-colors hover:bg-surface-2/50"
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleDone(task);
                    }}
                    className={cn(
                      "grid size-5 shrink-0 place-items-center rounded-full border transition-colors",
                      done
                        ? "border-[var(--apple-green)] bg-[var(--apple-green)] text-white"
                        : "border-line-strong hover:border-[var(--accent)]",
                    )}
                    aria-label={done ? "标为未完成" : "标为已完成"}
                  >
                    {done ? <Check className="size-3" /> : null}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className={cn("truncate text-[15px] font-medium", done ? "text-muted line-through" : "text-ink")}>
                        {task.title}
                      </p>
                      {recLabel ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] text-muted">
                          <Repeat className="size-3" />
                          {recLabel}
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                      {dateLabel ? (
                        <span className={cn("font-mono tabular-nums", overdue && "font-medium text-[var(--apple-red)]")}>
                          {dateLabel}
                          {timeStr ? ` · ${timeStr}` : ""}
                          {overdue ? "（已逾期）" : ""}
                        </span>
                      ) : (
                        <span>收件箱</span>
                      )}
                      {subTotal > 0 ? (
                        <span className="font-mono tabular-nums">
                          子任务 {subDone}/{subTotal}
                        </span>
                      ) : null}
                      {task.tags.map((tag) => {
                        const style = resolveTagStyle(tag, categories);
                        return (
                          <span
                            key={tag}
                            className={cn(
                              "inline-flex items-center rounded-md border px-1.5 py-[1px] text-[11px] font-medium",
                              style.pillClass,
                            )}
                          >
                            {tag}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium",
                      PRIORITY_META[task.priority].pillClass,
                    )}
                  >
                    {PRIORITY_META[task.priority].short}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
