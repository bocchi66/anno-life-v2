"use client";

import { useEffect, useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Maximize2,
  Minimize2,
  Plus,
  Repeat,
  Trash2,
  X,
} from "lucide-react";
import type { TaskPriority, TaskRecurrenceRule, TaskStatus } from "@/db/schema";
import type { TaskCategoryOption } from "@/lib/task-categories";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn, todayISO } from "@/lib/utils";
import { TaskCategoryPicker } from "./task-category-picker";
import { TaskMarkdownEditor } from "./task-markdown-editor";
import {
  PRIORITY_META,
  STATUS_META,
  combineDateAndTimeIso,
  diffDaysYmd,
  toHm,
  type TaskItem,
} from "./types";

export interface TaskSavePatch {
  title?: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  tags?: string[];
  isAllDay?: boolean;
  startDate?: string | null;
  dueDate?: string | null;
  startAt?: string | null;
  endAt?: string | null;
  recurrenceRule?: TaskRecurrenceRule | null;
  projectId?: string | null;
  goalId?: string | null;
}

export interface TaskCreatePayload {
  title: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  tags?: string[];
  isAllDay?: boolean;
  startDate?: string | null;
  dueDate?: string | null;
  startAt?: string | null;
  endAt?: string | null;
  recurrenceRule?: TaskRecurrenceRule | null;
  projectId?: string | null;
  goalId?: string | null;
  subtasks?: Array<{ title: string; completed: boolean }>;
}

function formatRemainingDaysBadge(dueDate: string, status: TaskStatus): { label: string; toneClass: string } | null {
  if (!dueDate || status === "done" || status === "cancelled") return null;
  const diff = diffDaysYmd(todayISO(), dueDate);
  if (diff === 0) {
    return {
      label: "今日截止",
      toneClass: "border-amber-500/25 bg-amber-500/14 text-amber-800 dark:text-amber-200",
    };
  }
  if (diff > 0) {
    return {
      label: `剩余 ${diff} 天`,
      toneClass: "border-emerald-500/25 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200",
    };
  }
  return {
    label: `已逾期 ${Math.abs(diff)} 天`,
    toneClass: "border-rose-500/25 bg-rose-500/14 text-rose-800 dark:text-rose-200",
  };
}

export function TaskNotionModal({
  open,
  onOpenChange,
  mode,
  task,
  initialStartDate,
  initialDueDate,
  initialHour,
  initialPriority = "p2",
  initialStatus = "todo",
  categories,
  onUpdateCategories,
  projectOptions = [],
  goalOptions = [],
  onCreate,
  onSave,
  onDelete,
  onAddSubtask,
  onToggleSubtask,
  onDeleteSubtask,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  task: TaskItem | null;
  initialStartDate?: string;
  initialDueDate?: string;
  initialHour?: number;
  initialPriority?: TaskPriority;
  initialStatus?: TaskStatus;
  categories: TaskCategoryOption[];
  onUpdateCategories: (next: TaskCategoryOption[]) => Promise<void>;
  projectOptions?: Array<{ id: string; title: string; goalId: string | null }>;
  goalOptions?: Array<{ id: string; title: string }>;
  onCreate: (payload: TaskCreatePayload) => Promise<void>;
  onSave: (taskId: string, patch: TaskSavePatch) => Promise<void>;
  onDelete: (taskId: string) => Promise<void>;
  onAddSubtask: (taskId: string, title: string) => Promise<void>;
  onToggleSubtask: (taskId: string, subtaskId: string, completed: boolean) => Promise<void>;
  onDeleteSubtask: (taskId: string, subtaskId: string) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [priority, setPriority] = useState<TaskPriority>("p2");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [projectId, setProjectId] = useState("");
  const [goalId, setGoalId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [isAllDay, setIsAllDay] = useState(true);
  const [startHm, setStartHm] = useState("09:00");
  const [endHm, setEndHm] = useState("10:00");
  const [freq, setFreq] = useState<"none" | "daily" | "weekly" | "monthly">("none");
  const [interval, setInterval] = useState("1");
  const [until, setUntil] = useState("");
  const [description, setDescription] = useState("");
  const [draftSubtasks, setDraftSubtasks] = useState<Array<{ title: string; completed: boolean }>>([]);
  const [newSubtask, setNewSubtask] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (mode === "edit" && task) {
      setTitle(task.title);
      setStatus(task.status);
      setPriority(task.priority);
      setSelectedTags(task.tags);
      setProjectId(task.projectId ?? "");
      setGoalId(task.goalId ?? "");
      setStartDate(task.startDate ?? task.dueDate ?? "");
      setDueDate(task.dueDate ?? task.startDate ?? "");
      setIsAllDay(task.isAllDay);
      setStartHm(toHm(task.startAt) || "09:00");
      setEndHm(toHm(task.endAt) || "10:00");
      setFreq(task.recurrenceRule?.freq ?? "none");
      setInterval(String(task.recurrenceRule?.interval ?? 1));
      setUntil(task.recurrenceRule?.until ?? "");
      setDescription(task.description ?? "");
      setMoreOpen(Boolean(task.recurrenceRule || task.projectId || task.goalId));
    } else {
      const baseStart = initialStartDate ?? initialDueDate ?? todayISO();
      const baseDue = initialDueDate ?? baseStart;
      const isTimed = initialHour !== undefined;
      setTitle("");
      setStatus(initialStatus);
      setPriority(initialPriority);
      setSelectedTags([]);
      setProjectId("");
      setGoalId("");
      setStartDate(baseStart);
      setDueDate(baseDue);
      setIsAllDay(!isTimed);
      setStartHm(isTimed ? `${String(initialHour).padStart(2, "0")}:00` : "09:00");
      setEndHm(isTimed ? `${String(Math.min(23, initialHour + 1)).padStart(2, "0")}:00` : "10:00");
      setFreq("none");
      setInterval("1");
      setUntil("");
      setDescription("");
      setDraftSubtasks([]);
      setMoreOpen(false);
    }
    setNewSubtask("");
    setExpanded(false);
  }, [open, mode, task, initialStartDate, initialDueDate, initialHour, initialPriority, initialStatus]);

  const remainingBadge = formatRemainingDaysBadge(dueDate || startDate, status);

  async function handleSubmit() {
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      const rawStart = startDate.trim() || (!isAllDay ? todayISO() : null);
      const rawDue = dueDate.trim() || rawStart;
      const normalizedStart = rawStart && rawDue && rawStart > rawDue ? rawDue : rawStart;
      const normalizedDue = rawDue;
      const recurrenceRule: TaskRecurrenceRule | null =
        freq === "none"
          ? null
          : {
              freq,
              interval: Math.max(1, Number(interval) || 1),
              ...(mode === "edit" && task?.recurrenceRule?.byWeekday?.length && freq === "weekly"
                ? { byWeekday: task.recurrenceRule.byWeekday }
                : {}),
              ...(until.trim() ? { until: until.trim() } : {}),
            };

      const startAt =
        !isAllDay && (normalizedStart || normalizedDue)
          ? combineDateAndTimeIso((normalizedStart || normalizedDue)!, startHm)
          : null;
      const endAt =
        !isAllDay && (normalizedDue || normalizedStart)
          ? combineDateAndTimeIso((normalizedDue || normalizedStart)!, endHm)
          : null;

      if (mode === "edit" && task) {
        await onSave(task.id, {
          title: title.trim(),
          description: description.trim() || null,
          status,
          priority,
          tags: selectedTags,
          isAllDay,
          startDate: normalizedStart,
          dueDate: normalizedDue,
          startAt,
          endAt,
          recurrenceRule,
          ...(projectOptions.length > 0 ? { projectId: projectId || null } : {}),
          ...(goalOptions.length > 0 ? { goalId: goalId || null } : {}),
        });
      } else {
        await onCreate({
          title: title.trim(),
          description: description.trim() || null,
          status,
          priority,
          tags: selectedTags,
          isAllDay,
          startDate: normalizedStart,
          dueDate: normalizedDue,
          startAt,
          endAt,
          recurrenceRule,
          ...(projectId ? { projectId } : {}),
          ...(goalId ? { goalId } : {}),
          ...(draftSubtasks.length > 0 ? { subtasks: draftSubtasks } : {}),
        });
      }
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleAddSubtaskClick() {
    const text = newSubtask.trim();
    if (!text) return;
    setNewSubtask("");
    if (mode === "edit" && task) {
      await onAddSubtask(task.id, text);
    } else {
      setDraftSubtasks((prev) => [...prev, { title: text, completed: false }]);
    }
  }

  async function handleDelete() {
    if (!task) return;
    setDeleting(true);
    try {
      await onDelete(task.id);
      setConfirmDelete(false);
      onOpenChange(false);
    } finally {
      setDeleting(false);
    }
  }

  const subtasksList =
    mode === "edit" && task
      ? task.subtasks.map((s) => ({ id: s.id, title: s.title, completed: s.completed }))
      : draftSubtasks.map((s, idx) => ({ id: String(idx), title: s.title, completed: s.completed }));

  const markdownInitialMode =
    mode === "edit" && Boolean(task?.description?.trim()) ? "preview" : "split";

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className={cn(
            "gap-0 overflow-hidden p-0 transition-[max-width,height] duration-200",
            expanded
              ? "h-[95vh] max-h-[95vh] w-[96vw] max-w-[96vw]"
              : "max-h-[94vh] w-[min(96vw,64rem)] max-w-5xl",
          )}
        >
          <DialogTitle className="sr-only">
            {mode === "create" ? "新建待办" : `编辑待办：${title || task?.title || ""}`}
          </DialogTitle>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmit();
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            className={cn(
              "flex flex-col",
              expanded ? "h-[95vh]" : "min-h-[84vh] max-h-[94vh]",
            )}
          >
            {/* Top Utility Header */}
            <div className="flex min-h-[54px] items-center justify-between border-b border-line px-6 py-3 pr-14">
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-[11px]">
                  {mode === "create" ? "新建待办" : "待办详情"}
                </Badge>
                {remainingBadge ? (
                  <span
                    className={cn(
                      "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
                      remainingBadge.toneClass,
                    )}
                  >
                    {remainingBadge.label}
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs text-muted hover:text-ink"
                  onClick={() => setExpanded((v) => !v)}
                  aria-label={expanded ? "还原默认窗口大小" : "展开大屏写作"}
                  title={expanded ? "还原默认窗口大小" : "展开大屏写作"}
                >
                  {expanded ? (
                    <>
                      <Minimize2 className="size-3.5" />
                      <span className="hidden sm:inline">还原</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="size-3.5" />
                      <span className="hidden sm:inline">放大</span>
                    </>
                  )}
                </Button>
                {mode === "edit" && task ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs text-muted hover:text-[var(--apple-red)]"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 className="size-3.5" /> 删除
                  </Button>
                ) : null}
              </div>
            </div>

            {/* Scrollable Notion-style Body */}
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 sm:px-9">
              {/* Big Borderless Notion Title */}
              <div>
                <input
                  autoFocus={mode === "create"}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="待办标题…"
                  maxLength={300}
                  className="w-full bg-transparent text-2xl font-semibold tracking-tight text-ink outline-none placeholder:text-muted/45 sm:text-[1.75rem]"
                />
              </div>

              {/* Property Rows */}
              <div className="space-y-3 rounded-xl border border-line/80 bg-surface-2/25 p-4 text-sm">
                {/* Status */}
                <div className="grid grid-cols-[88px_1fr] items-center gap-3">
                  <span className="text-xs font-medium text-muted">状态</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(["todo", "in_progress", "done", "cancelled"] as TaskStatus[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setStatus(s)}
                        className={cn(
                          "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                          status === s
                            ? cn("font-medium", STATUS_META[s].toneClass)
                            : "border-line text-muted hover:border-line-strong hover:text-ink",
                        )}
                      >
                        {STATUS_META[s].label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dates & Time */}
                <div className="grid grid-cols-[88px_1fr] items-start gap-3">
                  <span className="flex items-center gap-1.5 pt-1.5 text-xs font-medium text-muted">
                    <CalendarDays className="size-3.5" /> 日期
                  </span>
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        type="date"
                        value={startDate}
                        onChange={(e) => {
                          const nextStart = e.target.value;
                          setStartDate(nextStart);
                          if (nextStart && (!dueDate || nextStart > dueDate)) {
                            setDueDate(nextStart);
                          }
                        }}
                        className="h-8 w-[140px] text-xs"
                        aria-label="开始日期"
                      />
                      <span className="text-xs text-muted">→</span>
                      <Input
                        type="date"
                        value={dueDate}
                        onChange={(e) => {
                          const nextDue = e.target.value;
                          setDueDate(nextDue);
                          if (nextDue && startDate && nextDue < startDate) {
                            setStartDate(nextDue);
                          }
                        }}
                        className="h-8 w-[140px] text-xs"
                        aria-label="截止日期"
                      />
                      <label className="ml-1 flex cursor-pointer items-center gap-2 text-xs text-muted">
                        <span>全天</span>
                        <Switch checked={isAllDay} onCheckedChange={setIsAllDay} />
                      </label>
                    </div>

                    {!isAllDay ? (
                      <div className="flex items-center gap-2">
                        <Input
                          type="time"
                          value={startHm}
                          onChange={(e) => setStartHm(e.target.value)}
                          className="h-8 w-[112px] text-xs"
                          aria-label="开始时间"
                        />
                        <span className="text-xs text-muted">–</span>
                        <Input
                          type="time"
                          value={endHm}
                          onChange={(e) => setEndHm(e.target.value)}
                          className="h-8 w-[112px] text-xs"
                          aria-label="结束时间"
                        />
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Task Type Multi-Select */}
                <div className="grid grid-cols-[88px_1fr] items-start gap-3">
                  <span className="pt-1.5 text-xs font-medium text-muted">待办类型</span>
                  <TaskCategoryPicker
                    selected={selectedTags}
                    categories={categories}
                    onChangeSelected={setSelectedTags}
                    onUpdateCategories={onUpdateCategories}
                  />
                </div>

                {/* Priority */}
                <div className="grid grid-cols-[88px_1fr] items-center gap-3">
                  <span className="text-xs font-medium text-muted">优先级</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(["p1", "p2", "p3", "p4"] as TaskPriority[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPriority(p)}
                        className={cn(
                          "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                          priority === p
                            ? cn("font-medium", PRIORITY_META[p].pillClass)
                            : "border-line text-muted hover:border-line-strong hover:text-ink",
                        )}
                      >
                        {PRIORITY_META[p].label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* More properties (Recurrence / Project / Goal) */}
                <div className="border-t border-line/60 pt-2">
                  <button
                    type="button"
                    onClick={() => setMoreOpen((prev) => !prev)}
                    className="flex items-center gap-1 text-xs text-muted transition-colors hover:text-ink"
                  >
                    {moreOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                    <span>更多属性（重复规则 / 关联项目 / 目标）</span>
                  </button>

                  {moreOpen ? (
                    <div className="mt-3 space-y-3">
                      <div className="grid grid-cols-[88px_1fr] items-center gap-3">
                        <span className="flex items-center gap-1 text-xs font-medium text-muted">
                          <Repeat className="size-3" /> 重复
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <Select
                            value={freq}
                            onChange={(v) => setFreq(v as "none" | "daily" | "weekly" | "monthly")}
                            size="sm"
                            className="w-[120px]"
                            options={[
                              { value: "none", label: "不重复" },
                              { value: "daily", label: "按天重复" },
                              { value: "weekly", label: "按周重复" },
                              { value: "monthly", label: "按月重复" },
                            ]}
                          />
                          {freq !== "none" ? (
                            <>
                              <Input
                                type="number"
                                min={1}
                                max={365}
                                value={interval}
                                onChange={(e) => setInterval(e.target.value)}
                                className="h-8 w-[82px] text-xs"
                                placeholder="间隔"
                              />
                              <Input
                                type="date"
                                value={until}
                                onChange={(e) => setUntil(e.target.value)}
                                className="h-8 w-[140px] text-xs"
                                title="重复截止日期（可选）"
                              />
                            </>
                          ) : null}
                        </div>
                      </div>

                      <div className="grid grid-cols-[88px_1fr] items-center gap-3">
                        <span className="text-xs font-medium text-muted">所属项目</span>
                        <Select
                          value={projectId}
                          disabled={projectOptions.length === 0}
                          onChange={(nextProjectId) => {
                            setProjectId(nextProjectId);
                            if (!goalId && nextProjectId) {
                              const matched = projectOptions.find((p) => p.id === nextProjectId);
                              if (matched?.goalId) setGoalId(matched.goalId);
                            }
                          }}
                          size="sm"
                          options={
                            projectOptions.length === 0
                              ? [{ value: "", label: "暂无可选项目（可在「我的项目」新建）" }]
                              : [
                                  { value: "", label: "不关联项目" },
                                  ...projectOptions.map((p) => ({ value: p.id, label: p.title })),
                                ]
                          }
                        />
                      </div>

                      <div className="grid grid-cols-[88px_1fr] items-center gap-3">
                        <span className="text-xs font-medium text-muted">关联目标</span>
                        <Select
                          value={goalId}
                          disabled={goalOptions.length === 0}
                          onChange={setGoalId}
                          size="sm"
                          options={
                            goalOptions.length === 0
                              ? [{ value: "", label: "暂无可选目标（可在「目标 OKR」新建）" }]
                              : [
                                  { value: "", label: "不关联目标" },
                                  ...goalOptions.map((g) => ({ value: g.id, label: g.title })),
                                ]
                          }
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Subtasks Checklist */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted">子任务清单</p>
                {subtasksList.length > 0 ? (
                  <ul className="space-y-1">
                    {subtasksList.map((sub, idx) => (
                      <li
                        key={sub.id}
                        className="group flex items-center gap-2 rounded-lg border border-line/70 bg-surface-2/25 px-3 py-1.5 text-sm"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (mode === "edit" && task) {
                              void onToggleSubtask(task.id, sub.id, !sub.completed);
                            } else {
                              setDraftSubtasks((prev) =>
                                prev.map((s, sIdx) => (sIdx === idx ? { ...s, completed: !s.completed } : s)),
                              );
                            }
                          }}
                          className={cn(
                            "grid size-4 shrink-0 place-items-center rounded border transition-colors",
                            sub.completed
                              ? "border-[var(--apple-green)] bg-[var(--apple-green)] text-white"
                              : "border-line-strong",
                          )}
                          aria-label="切换子任务完成"
                        >
                          {sub.completed ? <Check className="size-3" /> : null}
                        </button>
                        <span className={cn("flex-1 text-xs", sub.completed && "text-muted line-through")}>
                          {sub.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (mode === "edit" && task) {
                              void onDeleteSubtask(task.id, sub.id);
                            } else {
                              setDraftSubtasks((prev) => prev.filter((_, sIdx) => sIdx !== idx));
                            }
                          }}
                          className="text-muted opacity-0 transition-opacity hover:text-[var(--apple-red)] group-hover:opacity-100"
                          aria-label="删除子任务"
                        >
                          <X className="size-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}

                <div className="flex items-center gap-2">
                  <Input
                    value={newSubtask}
                    onChange={(e) => setNewSubtask(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        e.stopPropagation();
                        void handleAddSubtaskClick();
                      }
                    }}
                    placeholder="添加子任务步骤后按回车…"
                    className="h-8 flex-1 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleAddSubtaskClick()}
                    disabled={!newSubtask.trim()}
                  >
                    <Plus className="size-3.5" />
                  </Button>
                </div>
              </div>

              <div className="flex-1 border-t border-line pt-4">
                <TaskMarkdownEditor
                  value={description}
                  onChange={setDescription}
                  initialMode={markdownInitialMode}
                  allowSplit
                  minHeightPx={expanded ? 600 : 420}
                  entityType="task"
                  entityId={task?.id}
                />
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-line bg-surface-2/30 px-6 py-3">
              <span className="hidden text-xs text-muted sm:inline">⌘ / Ctrl + Enter 保存</span>
              <div className="ml-auto flex items-center gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => onOpenChange(false)}>
                  取消
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  variant="accent"
                  loading={saving}
                  disabled={!title.trim()}
                >
                  {mode === "create" ? "创建待办" : "保存更改"}
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="确认删除该待办？"
        description="删除后无法恢复，其子任务也会一并清除。"
        loading={deleting}
        onConfirm={() => void handleDelete()}
      />
    </>
  );
}
