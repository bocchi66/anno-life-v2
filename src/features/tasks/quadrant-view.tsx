"use client";

import { useState } from "react";
import { Check, Plus, Repeat } from "lucide-react";
import type { TaskPriority } from "@/db/schema";
import { cn, todayISO } from "@/lib/utils";
import {
  PRIORITY_META,
  formatRecurrenceLabel,
  formatTaskDateSpan,
  getTaskDateSpan,
  type TaskItem,
} from "./types";

const QUADRANTS: TaskPriority[] = ["p1", "p2", "p3", "p4"];

export function QuadrantView({
  tasks,
  onSelectTask,
  onToggleDone,
  onContextMenuTask,
  onChangePriority,
  onInlineCreate,
}: {
  tasks: TaskItem[];
  onSelectTask: (task: TaskItem) => void;
  onToggleDone: (task: TaskItem) => void;
  onContextMenuTask?: (event: React.MouseEvent, task: TaskItem) => void;
  onChangePriority: (taskId: string, priority: TaskPriority) => void;
  onInlineCreate: (title: string, priority: TaskPriority) => Promise<void>;
}) {
  const today = todayISO();
  const [dragOver, setDragOver] = useState<TaskPriority | null>(null);
  const [drafts, setDrafts] = useState<Record<TaskPriority, string>>({ p1: "", p2: "", p3: "", p4: "" });

  const openTasks = tasks.filter((t) => t.status !== "done" && t.status !== "cancelled");

  async function submitInline(priority: TaskPriority) {
    const text = drafts[priority].trim();
    if (!text) return;
    setDrafts((prev) => ({ ...prev, [priority]: "" }));
    await onInlineCreate(text, priority);
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {QUADRANTS.map((priority) => {
        const meta = PRIORITY_META[priority];
        const items = openTasks.filter((t) => t.priority === priority);
        const isOver = dragOver === priority;

        return (
          <section
            key={priority}
            onDragOver={(e) => {
              e.preventDefault();
              if (dragOver !== priority) setDragOver(priority);
            }}
            onDragLeave={() => {
              if (dragOver === priority) setDragOver(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(null);
              const taskId = e.dataTransfer.getData("text/task-id");
              if (taskId) onChangePriority(taskId, priority);
            }}
            className={cn(
              "surface-card flex min-h-[280px] flex-col p-4 transition-colors",
              isOver && "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_6%,var(--surface))]",
            )}
          >
            <header className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2">
                <span className="size-2.5 rounded-full" style={{ backgroundColor: meta.dotColor }} />
                <div>
                  <h3 className="text-sm font-semibold text-ink">{meta.label}</h3>
                  <p className="text-xs text-muted">{meta.quadrantHint}</p>
                </div>
              </div>
              <span className="font-mono text-xs tabular-nums text-muted">{items.length}</span>
            </header>

            <ul className="mt-3 flex-1 space-y-2">
              {items.map((task) => {
                const span = getTaskDateSpan(task);
                const dateLabel = formatTaskDateSpan(task, true);
                const overdue = Boolean(span && span.end < today);
                const rec = formatRecurrenceLabel(task.recurrenceRule);
                return (
                  <li
                    key={task.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("text/task-id", task.id)}
                    onClick={() => onSelectTask(task)}
                    onContextMenu={(e) => onContextMenuTask?.(e, task)}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-surface-2/40 px-3 py-2 transition-colors hover:border-line-strong"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleDone(task);
                      }}
                      className="grid size-4.5 shrink-0 place-items-center rounded-full border border-line-strong hover:border-[var(--accent)]"
                      aria-label="标为已完成"
                    >
                      <Check className="size-2.5 opacity-0" />
                    </button>
                    <span className="min-w-0 flex-1 truncate text-sm text-ink">{task.title}</span>
                    {rec ? <Repeat className="size-3 shrink-0 text-muted" /> : null}
                    {dateLabel ? (
                      <span className={cn("shrink-0 font-mono text-xs", overdue ? "text-[var(--apple-red)]" : "text-muted")}>
                        {dateLabel}
                      </span>
                    ) : null}
                  </li>
                );
              })}
              {items.length === 0 ? (
                <li className="py-8 text-center text-xs text-muted">拖拽任务到此象限或下方快速添加</li>
              ) : null}
            </ul>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitInline(priority);
              }}
              className="mt-3 flex items-center gap-2 border-t border-line/70 pt-2.5"
            >
              <Plus className="size-3.5 shrink-0 text-muted" />
              <input
                value={drafts[priority]}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [priority]: e.target.value }))}
                placeholder={`添加到 ${meta.short}…`}
                className="w-full bg-transparent text-xs text-ink outline-none placeholder:text-muted/70"
              />
            </form>
          </section>
        );
      })}
    </div>
  );
}
