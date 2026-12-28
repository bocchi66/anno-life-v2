"use client";

import { useState } from "react";
import { Check, Plus, Repeat } from "lucide-react";
import type { TaskStatus } from "@/db/schema";
import { DEFAULT_TASK_CATEGORIES, resolveTagStyle, type TaskCategoryOption } from "@/lib/task-categories";
import { cn, todayISO } from "@/lib/utils";
import {
  PRIORITY_META,
  STATUS_META,
  formatRecurrenceLabel,
  formatTaskDateSpan,
  getTaskDateSpan,
  type TaskItem,
} from "./types";

const COLUMNS: TaskStatus[] = ["todo", "in_progress", "done"];

export function BoardView({
  tasks,
  categories = DEFAULT_TASK_CATEGORIES,
  onSelectTask,
  onToggleDone,
  onContextMenuTask,
  onChangeStatus,
  onInlineCreate,
}: {
  tasks: TaskItem[];
  categories?: TaskCategoryOption[];
  onSelectTask: (task: TaskItem) => void;
  onToggleDone: (task: TaskItem) => void;
  onContextMenuTask?: (event: React.MouseEvent, task: TaskItem) => void;
  onChangeStatus: (taskId: string, status: TaskStatus) => void;
  onInlineCreate: (title: string, status: TaskStatus) => Promise<void>;
}) {
  const today = todayISO();
  const [dragOver, setDragOver] = useState<TaskStatus | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  async function submitInline(status: TaskStatus) {
    const text = (drafts[status] ?? "").trim();
    if (!text) return;
    setDrafts((prev) => ({ ...prev, [status]: "" }));
    await onInlineCreate(text, status);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {COLUMNS.map((status) => {
        const items = tasks.filter((t) => t.status === status);
        const isOver = dragOver === status;
        const doneCol = status === "done";

        return (
          <section
            key={status}
            onDragOver={(e) => {
              e.preventDefault();
              if (dragOver !== status) setDragOver(status);
            }}
            onDragLeave={() => {
              if (dragOver === status) setDragOver(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(null);
              const taskId = e.dataTransfer.getData("text/task-id");
              if (taskId) onChangeStatus(taskId, status);
            }}
            className={cn(
              "surface-card flex min-h-[360px] flex-col p-4 transition-colors",
              isOver && "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_6%,var(--surface))]",
            )}
          >
            <header className="flex items-center justify-between border-b border-line pb-3">
              <span className={cn("rounded-full border px-2.5 py-0.5 text-xs font-medium", STATUS_META[status].toneClass)}>
                {STATUS_META[status].label}
              </span>
              <span className="font-mono text-xs tabular-nums text-muted">{items.length}</span>
            </header>

            <ul className="mt-3 flex-1 space-y-2.5">
              {items.map((task) => {
                const span = getTaskDateSpan(task);
                const dateLabel = formatTaskDateSpan(task, true);
                const overdue = !doneCol && Boolean(span && span.end < today);
                const rec = formatRecurrenceLabel(task.recurrenceRule);
                return (
                  <li
                    key={task.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("text/task-id", task.id)}
                    onClick={() => onSelectTask(task)}
                    onContextMenu={(e) => onContextMenuTask?.(e, task)}
                    className="cursor-pointer space-y-2 rounded-xl border border-line bg-surface-2/40 p-3 transition-colors hover:border-line-strong"
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleDone(task);
                        }}
                        className={cn(
                          "mt-0.5 grid size-4.5 shrink-0 place-items-center rounded-full border transition-colors",
                          doneCol
                            ? "border-[var(--apple-green)] bg-[var(--apple-green)] text-white"
                            : "border-line-strong hover:border-[var(--accent)]",
                        )}
                        aria-label={doneCol ? "标为未完成" : "标为已完成"}
                      >
                        {doneCol ? <Check className="size-2.5" /> : null}
                      </button>
                      <p className={cn("min-w-0 flex-1 text-sm font-medium leading-snug", doneCol && "text-muted line-through")}>
                        {task.title}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pl-7 text-xs text-muted">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {dateLabel ? (
                          <span className={cn("font-mono", overdue && "text-[var(--apple-red)]")}>{dateLabel}</span>
                        ) : null}
                        {task.tags.map((tag) => (
                          <span
                            key={tag}
                            className={cn(
                              "inline-flex items-center rounded border px-1.5 py-[1px] text-[10px] font-medium",
                              resolveTagStyle(tag, categories).pillClass,
                            )}
                          >
                            {tag}
                          </span>
                        ))}
                        {rec ? (
                          <span className="inline-flex items-center gap-1">
                            <Repeat className="size-3" /> {rec}
                          </span>
                        ) : null}
                      </div>
                      <span className={cn("rounded-full border px-2 py-0.5 font-mono text-[11px]", PRIORITY_META[task.priority].pillClass)}>
                        {PRIORITY_META[task.priority].short}
                      </span>
                    </div>
                  </li>
                );
              })}
              {items.length === 0 ? (
                <li className="py-12 text-center text-xs text-muted">拖拽卡片到此处调整状态</li>
              ) : null}
            </ul>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitInline(status);
              }}
              className="mt-3 flex items-center gap-2 border-t border-line/70 pt-2.5"
            >
              <Plus className="size-3.5 shrink-0 text-muted" />
              <input
                value={drafts[status] ?? ""}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [status]: e.target.value }))}
                placeholder="新建任务…"
                className="w-full bg-transparent text-xs text-ink outline-none placeholder:text-muted/70"
              />
            </form>
          </section>
        );
      })}
    </div>
  );
}
