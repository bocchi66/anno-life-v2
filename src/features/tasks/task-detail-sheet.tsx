"use client";

import { useEffect, useState } from "react";
import { Check, Plus, Repeat, Trash2 } from "lucide-react";
import type { TaskPriority, TaskRecurrenceRule, TaskStatus } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { cn, todayISO } from "@/lib/utils";
import { TaskMarkdownEditor } from "./task-markdown-editor";
import { combineDateAndTimeIso, toHm, type TaskItem } from "./types";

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

export function TaskDetailSheet({
  task,
  open,
  onOpenChange,
  projectOptions = [],
  goalOptions = [],
  onSave,
  onDelete,
  onAddSubtask,
  onToggleSubtask,
  onDeleteSubtask,
}: {
  task: TaskItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectOptions?: Array<{ id: string; title: string; goalId: string | null }>;
  goalOptions?: Array<{ id: string; title: string }>;
  onSave: (taskId: string, patch: TaskSavePatch) => Promise<void>;
  onDelete: (taskId: string) => Promise<void>;
  onAddSubtask: (taskId: string, title: string) => Promise<void>;
  onToggleSubtask: (taskId: string, subtaskId: string, completed: boolean) => Promise<void>;
  onDeleteSubtask: (taskId: string, subtaskId: string) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [priority, setPriority] = useState<TaskPriority>("p2");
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
  const [tagsInput, setTagsInput] = useState("");
  const [description, setDescription] = useState("");
  const [newSubtask, setNewSubtask] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setStatus(task.status);
    setPriority(task.priority);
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
    setTagsInput(task.tags.join(", "));
    setDescription(task.description ?? "");
    setNewSubtask("");
  }, [task]);

  if (!task) return null;

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    if (!task || !title.trim()) return;
    setSaving(true);
    try {
      const rawStart = startDate.trim() || (!isAllDay ? todayISO() : null);
      const rawDue = dueDate.trim() || rawStart;
      const normalizedStart = rawStart && rawDue && rawStart > rawDue ? rawDue : rawStart;
      const normalizedDue = rawDue;
      const parsedTags = [
        ...new Set(
          tagsInput
            .split(/[,，\s]+/)
            .map((t) => t.replace(/^#/, "").trim())
            .filter(Boolean),
        ),
      ];
      const recurrenceRule: TaskRecurrenceRule | null =
        freq === "none"
          ? null
          : {
              freq,
              interval: Math.max(1, Number(interval) || 1),
              ...(freq === "weekly" && task.recurrenceRule?.byWeekday?.length
                ? { byWeekday: task.recurrenceRule.byWeekday }
                : {}),
              ...(until.trim() ? { until: until.trim() } : {}),
            };

      await onSave(task.id, {
        title: title.trim(),
        description: description.trim() || null,
        status,
        priority,
        tags: parsedTags,
        isAllDay,
        startDate: normalizedStart,
        dueDate: normalizedDue,
        startAt:
          !isAllDay && (normalizedStart || normalizedDue)
            ? combineDateAndTimeIso((normalizedStart || normalizedDue)!, startHm)
            : null,
        endAt:
          !isAllDay && (normalizedDue || normalizedStart)
            ? combineDateAndTimeIso((normalizedDue || normalizedStart)!, endHm)
            : null,
        recurrenceRule,
        ...(projectOptions.length > 0 ? { projectId: projectId || null } : {}),
        ...(goalOptions.length > 0 ? { goalId: goalId || null } : {}),
      });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleAddSubtask(event: React.FormEvent) {
    event.preventDefault();
    if (!task || !newSubtask.trim()) return;
    const text = newSubtask.trim();
    setNewSubtask("");
    await onAddSubtask(task.id, text);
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

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="right" className="w-[min(100vw,30rem)]">
          <SheetHeader>
            <SheetTitle>编辑任务详情</SheetTitle>
          </SheetHeader>

          <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col">
            <SheetBody className="space-y-5">
              <div className="space-y-1.5">
                <Label>标题</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>状态</Label>
                  <Select
                    value={status}
                    onChange={(v) => setStatus(v as TaskStatus)}
                    size="sm"
                    options={[
                      { value: "todo", label: "待办" },
                      { value: "in_progress", label: "进行中" },
                      { value: "done", label: "已完成" },
                      { value: "cancelled", label: "已取消" },
                    ]}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>优先级</Label>
                  <Select
                    value={priority}
                    onChange={(v) => setPriority(v as TaskPriority)}
                    size="sm"
                    options={[
                      { value: "p1", label: "P1 · 重要且紧急" },
                      { value: "p2", label: "P2 · 重要不紧急" },
                      { value: "p3", label: "P3 · 紧急不重要" },
                      { value: "p4", label: "P4 · 不紧急不重要" },
                    ]}
                  />
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-line bg-surface-2/40 p-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>开始日期</Label>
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
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>截止日期</Label>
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
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-xs text-muted">全天任务</span>
                  <Switch checked={isAllDay} onCheckedChange={setIsAllDay} />
                </div>

                {!isAllDay ? (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>开始时间</Label>
                      <Input type="time" value={startHm} onChange={(e) => setStartHm(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label>结束时间</Label>
                      <Input type="time" value={endHm} onChange={(e) => setEndHm(e.target.value)} />
                    </div>
                  </div>
                ) : null}

                <div className="space-y-2 border-t border-line/60 pt-3">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-muted">
                    <Repeat className="size-3.5" />
                    <span>重复规则</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <Select
                      value={freq}
                      onChange={(v) => setFreq(v as "none" | "daily" | "weekly" | "monthly")}
                      size="sm"
                      options={[
                        { value: "none", label: "不重复" },
                        { value: "daily", label: "按天重复" },
                        { value: "weekly", label: "按周重复" },
                        { value: "monthly", label: "按月重复" },
                      ]}
                    />
                    {freq !== "none" ? (
                      <Input
                        type="number"
                        min={1}
                        max={365}
                        value={interval}
                        onChange={(e) => setInterval(e.target.value)}
                        placeholder="间隔（1）"
                      />
                    ) : null}
                  </div>
                  {freq !== "none" ? (
                    <div className="space-y-1">
                      <Label>重复截止日期（可选）</Label>
                      <Input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
                    </div>
                  ) : null}
                </div>
              </div>

              {(projectOptions.length > 0 || goalOptions.length > 0) ? (
                <div className="grid grid-cols-2 gap-3">
                  {projectOptions.length > 0 ? (
                    <div className="space-y-1.5">
                      <Label>所属项目</Label>
                      <Select
                        value={projectId}
                        onChange={(nextProjectId) => {
                          setProjectId(nextProjectId);
                          if (!goalId && nextProjectId) {
                            const matched = projectOptions.find((p) => p.id === nextProjectId);
                            if (matched?.goalId) setGoalId(matched.goalId);
                          }
                        }}
                        size="sm"
                        options={[
                          { value: "", label: "不关联项目" },
                          ...projectOptions.map((p) => ({ value: p.id, label: p.title })),
                        ]}
                      />
                    </div>
                  ) : null}
                  {goalOptions.length > 0 ? (
                    <div className="space-y-1.5">
                      <Label>关联目标</Label>
                      <Select
                        value={goalId}
                        onChange={setGoalId}
                        size="sm"
                        options={[
                          { value: "", label: "不关联目标" },
                          ...goalOptions.map((g) => ({ value: g.id, label: g.title })),
                        ]}
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="space-y-1.5">
                <Label>标签（逗号或空格分隔）</Label>
                <Input
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="工作, 阅读, 健身"
                />
              </div>

              <div className="space-y-1.5">
                <Label>备注（支持 Markdown 与上传图片）</Label>
                <TaskMarkdownEditor
                  value={description}
                  onChange={setDescription}
                  initialMode={task.description?.trim() ? "preview" : "edit"}
                  allowSplit={false}
                  minHeightPx={200}
                  entityType="task"
                  entityId={task.id}
                  placeholder="补充细节、参考链接或粘贴/拖拽上传图片（支持 Markdown）…"
                />
              </div>

              <div className="space-y-2.5 border-t border-line pt-4">
                <div className="flex items-center justify-between">
                  <Label>子任务（{task.subtasks.filter((s) => s.completed).length}/{task.subtasks.length}）</Label>
                </div>
                {task.subtasks.length > 0 ? (
                  <ul className="space-y-1.5">
                    {task.subtasks.map((sub) => (
                      <li
                        key={sub.id}
                        className="flex items-center gap-2 rounded-lg border border-line bg-surface-2/40 px-2.5 py-2"
                      >
                        <button
                          type="button"
                          onClick={() => void onToggleSubtask(task.id, sub.id, !sub.completed)}
                          className={cn(
                            "grid size-5 shrink-0 place-items-center rounded-full border transition-colors",
                            sub.completed
                              ? "border-[var(--apple-green)] bg-[var(--apple-green)] text-white"
                              : "border-line-strong hover:border-[var(--accent)]",
                          )}
                          aria-label={sub.completed ? "取消完成子任务" : "完成子任务"}
                        >
                          {sub.completed ? <Check className="size-3" /> : null}
                        </button>
                        <span className={cn("min-w-0 flex-1 text-sm", sub.completed && "text-muted line-through")}>
                          {sub.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => void onDeleteSubtask(task.id, sub.id)}
                          className="text-muted transition-colors hover:text-[var(--apple-red)]"
                          aria-label="删除子任务"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}

                <div className="flex gap-2">
                  <Input
                    value={newSubtask}
                    onChange={(e) => setNewSubtask(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleAddSubtask(e);
                      }
                    }}
                    placeholder="添加子任务后按回车…"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={(e) => void handleAddSubtask(e)}
                    disabled={!newSubtask.trim()}
                  >
                    <Plus className="size-3.5" />
                  </Button>
                </div>
              </div>
            </SheetBody>

            <SheetFooter className="items-center justify-between sm:justify-between">
              <Button type="button" size="sm" variant="ghost" className="text-[var(--apple-red)]" onClick={() => setConfirmDelete(true)}>
                <Trash2 className="size-3.5" /> 删除
              </Button>
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => onOpenChange(false)}>
                  取消
                </Button>
                <Button type="submit" size="sm" variant="accent" loading={saving} disabled={!title.trim()}>
                  保存修改
                </Button>
              </div>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        onConfirm={() => void handleDelete()}
        loading={deleting}
        title={`删除「${task.title}」？`}
        description="任务及其全部子任务将被永久删除。"
      />
    </>
  );
}
