"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Edit3,
  Plus,
  Repeat,
  RotateCcw,
  Target,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { ProjectStatus, TaskPriority, TaskStatus } from "@/db/schema";
import { MarkdownContent } from "@/components/markdown-content";
import { Button } from "@/components/ui/button";
import { useContextMenu } from "@/components/ui/context-menu";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

const TaskMarkdownEditor = dynamic(
  () => import("@/features/tasks/task-markdown-editor").then((m) => m.TaskMarkdownEditor),
  {
    ssr: false,
    loading: () => <div className="min-h-[120px] animate-pulse rounded-xl border border-line bg-surface-2/40" />,
  },
);
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/skeleton";
import { TaskDetailSheet, type TaskSavePatch } from "@/features/tasks/task-detail-sheet";
import {
  PRIORITY_META,
  formatRecurrenceLabel,
  formatTaskDateSpan,
  getTaskDateSpan,
  serializeTask,
  type TaskItem,
  type TaskSubtaskItem,
} from "@/features/tasks/types";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { cn, todayISO } from "@/lib/utils";
import {
  PROJECT_STATUS_META,
  formatGoalProjectDateRange,
  type FocusAreaItem,
  type GoalItem,
  type ProjectDetailItem,
} from "./types";

export function ProjectDetailView({
  initialDetail,
  areas,
  goals,
  projectOptions,
  goalOptions,
}: {
  initialDetail: ProjectDetailItem;
  areas: FocusAreaItem[];
  goals: GoalItem[];
  projectOptions: Array<{ id: string; title: string; goalId: string | null }>;
  goalOptions: Array<{ id: string; title: string }>;
}) {
  const router = useRouter();
  const { openContextMenu } = useContextMenu();
  const today = todayISO();
  const [deletingTask, setDeletingTask] = useState<TaskItem | null>(null);
  const [deleteTaskBusy, setDeleteTaskBusy] = useState(false);
  const [project, setProject] = useState<ProjectDetailItem>(initialDetail);
  const [tasks, setTasks] = useState<TaskItem[]>(initialDetail.tasks);

  const [quickTitle, setQuickTitle] = useState("");
  const [quickPriority, setQuickPriority] = useState<TaskPriority>("p2");
  const [creatingTask, setCreatingTask] = useState(false);

  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const editingTask = useMemo(
    () => tasks.find((t) => t.id === editingTaskId) ?? null,
    [tasks, editingTaskId],
  );

  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState(project.title);
  const [editDesc, setEditDesc] = useState(project.description ?? "");
  const [editAreaId, setEditAreaId] = useState(project.areaId ?? "");
  const [editGoalId, setEditGoalId] = useState(project.goalId ?? "");
  const [editStatus, setEditStatus] = useState<ProjectStatus>(project.status);
  const [editStartDate, setEditStartDate] = useState(project.startDate ?? "");
  const [editDueDate, setEditDueDate] = useState(project.dueDate ?? "");
  const [editIsLongTerm, setEditIsLongTerm] = useState(Boolean(project.isLongTerm));
  const [savingProject, setSavingProject] = useState(false);

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingProject, setDeletingProject] = useState(false);

  const stats = useMemo(() => {
    const active = tasks.filter((t) => t.status !== "cancelled");
    const done = active.filter((t) => t.status === "done").length;
    const total = active.length;
    const progress =
      total > 0 ? Math.round((done / total) * 100) : project.status === "completed" ? 100 : 0;
    return { total, done, open: total - done, progress };
  }, [project.status, tasks]);

  async function updateProjectMeta(patch: Record<string, unknown>) {
    try {
      const updated = await apiFetch<ProjectDetailItem>(`/api/projects/${project.id}`, {
        method: "PATCH",
        ...jsonBody(patch),
      });
      setProject((prev) => ({ ...prev, ...updated }));
      toast.success("项目信息已更新");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新项目失败");
    }
  }

  async function submitProjectEdit(event: React.FormEvent) {
    event.preventDefault();
    if (!editTitle.trim()) return;
    setSavingProject(true);
    try {
      await updateProjectMeta({
        title: editTitle.trim(),
        description: editDesc.trim() || null,
        areaId: editAreaId || null,
        goalId: editGoalId || null,
        status: editStatus,
        startDate: editStartDate || null,
        dueDate: editIsLongTerm ? null : editDueDate || null,
        isLongTerm: editIsLongTerm,
      });
      setEditOpen(false);
    } finally {
      setSavingProject(false);
    }
  }

  async function deleteProject() {
    setDeletingProject(true);
    try {
      await apiFetch(`/api/projects/${project.id}`, { method: "DELETE" });
      toast.success("项目已删除");
      router.push("/projects");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeletingProject(false);
    }
  }

  async function addProjectTask(event: React.FormEvent) {
    event.preventDefault();
    const text = quickTitle.trim();
    if (!text) return;
    setCreatingTask(true);
    try {
      const created = await apiFetch<TaskItem>("/api/tasks", {
        method: "POST",
        ...jsonBody({
          title: text,
          priority: quickPriority,
          startDate: today,
          dueDate: today,
          projectId: project.id,
          goalId: project.goalId ?? null,
        }),
      });
      const serialized = serializeTask(created as unknown as Parameters<typeof serializeTask>[0]);
      setTasks((prev) => [serialized, ...prev]);
      setQuickTitle("");
      toast.success("已添加到项目待办");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加待办失败");
    } finally {
      setCreatingTask(false);
    }
  }

  async function handlePatchTask(taskId: string, patch: TaskSavePatch) {
    try {
      const result = await apiFetch<{ task: TaskItem; nextTask: TaskItem | null }>(
        `/api/tasks/${taskId}`,
        {
          method: "PATCH",
          ...jsonBody(patch),
        },
      );
      const updated = serializeTask(result.task as unknown as Parameters<typeof serializeTask>[0]);
      setTasks((prev) => {
        const nextList = prev.map((t) => (t.id === taskId ? updated : t));
        if (result.nextTask) {
          const spawned = serializeTask(
            result.nextTask as unknown as Parameters<typeof serializeTask>[0],
          );
          return [spawned, ...nextList];
        }
        return nextList;
      });
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新待办失败");
    }
  }

  async function handleToggleDone(task: TaskItem) {
    const nextStatus: TaskStatus = task.status === "done" ? "todo" : "done";
    await handlePatchTask(task.id, { status: nextStatus });
  }

  async function handleDeleteTask(taskId: string) {
    try {
      await apiFetch(`/api/tasks/${taskId}`, { method: "DELETE" });
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      toast.success("待办已删除");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除待办失败");
    }
  }

  async function handleAddSubtask(taskId: string, title: string) {
    try {
      const sub = await apiFetch<TaskSubtaskItem>(`/api/tasks/${taskId}/subtasks`, {
        method: "POST",
        ...jsonBody({ title }),
      });
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, subtasks: [...t.subtasks, sub] } : t)),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加子任务失败");
    }
  }

  async function handleToggleSubtask(taskId: string, subtaskId: string, completed: boolean) {
    try {
      const updated = await apiFetch<TaskSubtaskItem>(
        `/api/tasks/${taskId}/subtasks/${subtaskId}`,
        {
          method: "PATCH",
          ...jsonBody({ completed }),
        },
      );
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? { ...t, subtasks: t.subtasks.map((s) => (s.id === subtaskId ? updated : s)) }
            : t,
        ),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新子任务失败");
    }
  }

  async function handleDeleteSubtask(taskId: string, subtaskId: string) {
    try {
      await apiFetch(`/api/tasks/${taskId}/subtasks/${subtaskId}`, { method: "DELETE" });
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId ? { ...t, subtasks: t.subtasks.filter((s) => s.id !== subtaskId) } : t,
        ),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除子任务失败");
    }
  }

  return (
    <div className="fade-up space-y-6">
      <div>
        <Link
          href="/projects"
          className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-3.5" /> 返回我的项目
        </Link>
      </div>

      <header className="surface-card space-y-4 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="size-3 rounded-full"
                style={{ backgroundColor: project.color }}
              />
              {project.area ? (
                <span className="rounded-full border border-line bg-surface-2/70 px-2.5 py-0.5 text-xs font-medium text-ink-soft">
                  {project.area.name}
                </span>
              ) : null}
              {project.goal ? (
                <Link
                  href="/goals"
                  className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2/70 px-2.5 py-0.5 text-xs text-ink-soft hover:border-line-strong"
                >
                  <Target className="size-3 text-[var(--accent)]" />
                  {project.goal.title}
                </Link>
              ) : null}
              {(() => {
                const dateLabel = formatGoalProjectDateRange(
                  project.startDate,
                  project.dueDate,
                  project.isLongTerm,
                );
                if (!dateLabel) return null;
                return (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs tabular-nums",
                      project.isLongTerm
                        ? "border-[var(--primitive-info-border)] bg-[var(--primitive-info-surface)] font-medium text-[var(--apple-blue)]"
                        : "border-transparent text-muted",
                    )}
                  >
                    <CalendarDays className="size-3.5" />
                    {dateLabel}
                  </span>
                );
              })()}
            </div>

            <h1 className="display text-3xl leading-tight">{project.title}</h1>
            {project.description ? (
              <MarkdownContent content={project.description} className="text-sm text-ink-soft" />
            ) : null}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Select
              value={project.status}
              onChange={(v) => void updateProjectMeta({ status: v as ProjectStatus })}
              size="sm"
              className="w-[116px]"
              aria-label="项目状态"
              options={[
                { value: "planned", label: PROJECT_STATUS_META.planned.label },
                { value: "active", label: PROJECT_STATUS_META.active.label },
                { value: "on_hold", label: PROJECT_STATUS_META.on_hold.label },
                { value: "completed", label: PROJECT_STATUS_META.completed.label },
                { value: "archived", label: PROJECT_STATUS_META.archived.label },
              ]}
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setEditTitle(project.title);
                setEditDesc(project.description ?? "");
                setEditAreaId(project.areaId ?? "");
                setEditGoalId(project.goalId ?? "");
                setEditStatus(project.status);
                setEditStartDate(project.startDate ?? "");
                setEditDueDate(project.dueDate ?? "");
                setEditIsLongTerm(Boolean(project.isLongTerm));
                setEditOpen(true);
              }}
            >
              <Edit3 className="size-3.5" /> 编辑
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="text-[var(--apple-red)]"
              onClick={() => setConfirmDeleteOpen(true)}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        </div>

        <div className="space-y-1.5 border-t border-line pt-4">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted">
              关联待办进度（已完成 {stats.done} / {stats.total} 项）
            </span>
            <span className="font-mono font-semibold tabular-nums text-ink">
              {stats.progress}%
            </span>
          </div>
          <Progress value={stats.progress} max={100} />
        </div>
      </header>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold tracking-tight">项目待办清单</h2>
          <Link href="/tasks" className="text-xs font-medium text-[var(--accent)] hover:underline">
            在日历中查看 →
          </Link>
        </div>

        <form
          onSubmit={addProjectTask}
          className="surface-card flex flex-wrap items-center gap-2 p-3.5"
        >
          <div className="min-w-[200px] flex-1">
            <Input
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="在此项目下新增一条待办，按回车保存…"
            />
          </div>
          <Select
            value={quickPriority}
            onChange={(v) => setQuickPriority(v as TaskPriority)}
            size="sm"
            className="w-[126px]"
            options={[
              { value: "p1", label: "P1 紧急" },
              { value: "p2", label: "P2 重要" },
              { value: "p3", label: "P3 一般" },
              { value: "p4", label: "P4 延后" },
            ]}
          />
          <Button
            type="submit"
            size="sm"
            variant="accent"
            loading={creatingTask}
            disabled={!quickTitle.trim()}
          >
            <Plus className="size-3.5" /> 添加待办
          </Button>
        </form>

        {tasks.length === 0 ? (
          <EmptyState
            title="当前项目下还没有待办任务"
            description="在上方输入框添加任务，或者在 /tasks 详情抽屉中把现有任务归属到本项目。"
          />
        ) : (
          <div className="surface-card divide-y divide-line overflow-hidden">
            {tasks.map((task) => {
              const done = task.status === "done";
              const span = getTaskDateSpan(task);
              const dateLabel = formatTaskDateSpan(task);
              const overdue = !done && Boolean(span && span.end < today);
              const recLabel = formatRecurrenceLabel(task.recurrenceRule);
              const subDone = task.subtasks.filter((s) => s.completed).length;

              return (
                <div
                  key={task.id}
                  onClick={() => setEditingTaskId(task.id)}
                  onContextMenu={(e) => {
                    openContextMenu(e, {
                      title: task.title,
                      items: [
                        {
                          type: "item",
                          label: "编辑任务",
                          icon: <Edit3 />,
                          onSelect: () => setEditingTaskId(task.id),
                        },
                        {
                          type: "item",
                          label: done ? "标为未完成" : "标记已完成",
                          icon: done ? <RotateCcw /> : <Check className="text-[var(--apple-green)]" />,
                          onSelect: () => void handleToggleDone(task),
                        },
                        {
                          type: "pills",
                          label: "优先级",
                          options: (["p1", "p2", "p3", "p4"] as const).map((p) => ({
                            value: p,
                            label: p.toUpperCase(),
                            active: task.priority === p,
                            onSelect: () => {
                              if (task.priority !== p) void handlePatchTask(task.id, { priority: p });
                            },
                          })),
                        },
                        { type: "separator" },
                        {
                          type: "item",
                          label: "删除待办",
                          icon: <Trash2 />,
                          danger: true,
                          onSelect: () => setDeletingTask(task),
                        },
                      ],
                    });
                  }}
                  className="flex cursor-pointer items-center gap-3.5 px-4 py-3 transition-colors hover:bg-surface-2/50"
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleToggleDone(task);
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
                      <p
                        className={cn(
                          "truncate text-[15px] font-medium",
                          done ? "text-muted line-through" : "text-ink",
                        )}
                      >
                        {task.title}
                      </p>
                      {recLabel ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] text-muted">
                          <Repeat className="size-3" />
                          {recLabel}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-muted">
                      {dateLabel ? (
                        <span className={cn("font-mono", overdue && "text-[var(--apple-red)]")}>
                          {dateLabel}
                          {overdue ? "（已逾期）" : ""}
                        </span>
                      ) : null}
                      {task.subtasks.length > 0 ? (
                        <span className="font-mono">
                          子任务 {subDone}/{task.subtasks.length}
                        </span>
                      ) : null}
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
      </section>

      <TaskDetailSheet
        task={editingTask}
        open={Boolean(editingTask)}
        onOpenChange={(open) => {
          if (!open) setEditingTaskId(null);
        }}
        projectOptions={projectOptions}
        goalOptions={goalOptions}
        onSave={handlePatchTask}
        onDelete={handleDeleteTask}
        onAddSubtask={handleAddSubtask}
        onToggleSubtask={handleToggleSubtask}
        onDeleteSubtask={handleDeleteSubtask}
      />

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent title="编辑项目信息" className="max-w-2xl">
          <form onSubmit={submitProjectEdit} className="space-y-4">
            <div className="space-y-1.5">
              <Label>项目名称</Label>
              <Input
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>专注领域</Label>
                <Select
                  value={editAreaId}
                  onChange={setEditAreaId}
                  size="sm"
                  options={[
                    { value: "", label: "未分类" },
                    ...areas.map((a) => ({ value: a.id, label: a.name })),
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <Label>关联目标</Label>
                <Select
                  value={editGoalId}
                  onChange={setEditGoalId}
                  size="sm"
                  options={[
                    { value: "", label: "不关联" },
                    ...goals.map((g) => ({ value: g.id, label: g.title })),
                  ]}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>状态</Label>
                <Select
                  value={editStatus}
                  onChange={(v) => setEditStatus(v as ProjectStatus)}
                  size="sm"
                  options={[
                    { value: "planned", label: "规划中" },
                    { value: "active", label: "推进中" },
                    { value: "on_hold", label: "搁置" },
                    { value: "completed", label: "已完成" },
                    { value: "archived", label: "已归档" },
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <Label>开始日期</Label>
                <Input
                  type="date"
                  value={editStartDate}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEditStartDate(v);
                    if (!editIsLongTerm && v && editDueDate && v > editDueDate) {
                      setEditDueDate(v);
                    }
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label>截止日期</Label>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !editIsLongTerm;
                      setEditIsLongTerm(next);
                      if (next) setEditDueDate("");
                    }}
                    aria-pressed={editIsLongTerm}
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
                      editIsLongTerm
                        ? "border-[var(--accent)] bg-[var(--primitive-info-surface)] text-[var(--accent)]"
                        : "border-line bg-surface-2/60 text-muted hover:text-ink",
                    )}
                  >
                    长期
                  </button>
                </div>
                {editIsLongTerm ? (
                  <div className="flex h-9 items-center justify-center rounded-xl border border-dashed border-[var(--primitive-info-border)] bg-[var(--primitive-info-surface)]/45 px-3 text-xs font-medium text-[var(--accent)]">
                    长期进行（无固定截止日）
                  </div>
                ) : (
                  <Input
                    type="date"
                    value={editDueDate}
                    onChange={(e) => {
                      const v = e.target.value;
                      setEditDueDate(v);
                      if (v && editStartDate && v < editStartDate) setEditStartDate(v);
                    }}
                  />
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>项目说明（支持 Markdown，可选）</Label>
              <TaskMarkdownEditor
                value={editDesc}
                onChange={setEditDesc}
                initialMode="edit"
                rows={5}
                minHeightClass="min-h-[120px]"
                entityType="project"
                entityId={project.id}
                placeholder="写下目标产出、验收标准或参考资料（支持 Markdown、粘贴或拖拽图片）…"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setEditOpen(false)}
              >
                取消
              </Button>
              <Button
                type="submit"
                size="sm"
                variant="accent"
                loading={savingProject}
                disabled={!editTitle.trim()}
              >
                保存修改
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingTask)}
        onOpenChange={(open) => {
          if (!open && !deleteTaskBusy) setDeletingTask(null);
        }}
        onConfirm={async () => {
          if (!deletingTask || deleteTaskBusy) return;
          setDeleteTaskBusy(true);
          try {
            await handleDeleteTask(deletingTask.id);
            if (editingTaskId === deletingTask.id) setEditingTaskId(null);
            setDeletingTask(null);
          } finally {
            setDeleteTaskBusy(false);
          }
        }}
        loading={deleteTaskBusy}
        title={deletingTask ? `删除待办「${deletingTask.title}」？` : "删除待办？"}
        description="删除后无法恢复，其子任务也会一并清除。"
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        onConfirm={() => void deleteProject()}
        loading={deletingProject}
        title={`删除项目「${project.title}」？`}
        description="项目本身将被删除；其下的待办任务不会被删除，仅解除项目关联。"
      />
    </div>
  );
}
