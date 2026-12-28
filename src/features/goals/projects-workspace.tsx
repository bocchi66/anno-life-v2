"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  FolderKanban,
  Kanban,
  LayoutGrid,
  Plus,
  Target,
} from "lucide-react";
import { toast } from "sonner";
import type { ProjectStatus } from "@/db/schema";
import { MarkdownContent } from "@/components/markdown-content";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import {
  AREA_COLOR_PRESETS,
  PROJECT_STATUS_META,
  type FocusAreaItem,
  type GoalItem,
  type ProjectItem,
} from "./types";

const BOARD_COLUMNS: ProjectStatus[] = ["planned", "active", "on_hold", "completed"];

export function ProjectsWorkspace({
  initialProjects,
  areas,
  goals,
  initialGoalId,
}: {
  initialProjects: ProjectItem[];
  areas: FocusAreaItem[];
  goals: GoalItem[];
  initialGoalId?: string;
}) {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectItem[]>(initialProjects);
  const [viewMode, setViewMode] = useState<"grid" | "board">("grid");
  const [areaFilter, setAreaFilter] = useState("");
  const [goalFilter, setGoalFilter] = useState(initialGoalId ?? "");
  const [dragOverCol, setDragOverCol] = useState<ProjectStatus | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [areaId, setAreaId] = useState("");
  const [goalId, setGoalId] = useState(initialGoalId ?? "");
  const [status, setStatus] = useState<ProjectStatus>("active");
  const [color, setColor] = useState<string>("#007AFF");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [creating, setCreating] = useState(false);

  const visibleProjects = useMemo(() => {
    return projects.filter((p) => {
      if (p.status === "archived") return false;
      if (areaFilter && p.areaId !== areaFilter) return false;
      if (goalFilter && p.goalId !== goalFilter) return false;
      return true;
    });
  }, [areaFilter, goalFilter, projects]);

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    try {
      const created = await apiFetch<ProjectItem>("/api/projects", {
        method: "POST",
        ...jsonBody({
          title: title.trim(),
          description: description.trim() || null,
          areaId: areaId || null,
          goalId: goalId || null,
          status,
          color,
          startDate: startDate || null,
          dueDate: dueDate || null,
        }),
      });
      setProjects((prev) => [created, ...prev]);
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      toast.success("项目已创建");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "创建项目失败");
    } finally {
      setCreating(false);
    }
  }

  async function changeStatus(projectId: string, nextStatus: ProjectStatus) {
    const prev = projects;
    setProjects((curr) =>
      curr.map((p) => (p.id === projectId ? { ...p, status: nextStatus } : p)),
    );
    try {
      const updated = await apiFetch<ProjectItem>(`/api/projects/${projectId}`, {
        method: "PATCH",
        ...jsonBody({ status: nextStatus }),
      });
      setProjects((curr) => curr.map((p) => (p.id === projectId ? updated : p)));
      router.refresh();
    } catch (error) {
      setProjects(prev);
      toast.error(error instanceof Error ? error.message : "更新状态失败");
    }
  }

  return (
    <div className="fade-up space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow">GROWTH · PROJECTS</p>
          <h1 className="display mt-1.5 text-3xl leading-[1.1] sm:text-[2.5rem]">我的项目</h1>
          <p className="mt-2 text-sm text-muted">
            将目标拆解为有限周期的行动项目，并直接聚合 M1 待办完成进度。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Tabs
            variant="segmented"
            size="sm"
            value={viewMode}
            onValueChange={(v) => setViewMode(v as "grid" | "board")}
          >
            <TabsList>
              <TabsTrigger value="grid">
                <LayoutGrid /> 卡片
              </TabsTrigger>
              <TabsTrigger value="board">
                <Kanban /> 看板
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <Button asChild size="sm" variant="outline">
            <Link href="/goals">
              <Target className="size-3.5" />
              目标 OKR
            </Link>
          </Button>
          <Button size="sm" variant="accent" onClick={() => setCreateOpen(true)}>
            <Plus className="size-3.5" />
            新建项目
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2.5">
        <Select
          value={areaFilter}
          onChange={setAreaFilter}
          size="sm"
          className="w-[150px]"
          aria-label="按领域筛选"
          options={[
            { value: "", label: "全部领域" },
            ...areas.map((a) => ({ value: a.id, label: a.name })),
          ]}
        />
        <Select
          value={goalFilter}
          onChange={setGoalFilter}
          size="sm"
          className="w-[210px]"
          aria-label="按目标筛选"
          options={[
            { value: "", label: "全部目标" },
            ...goals.map((g) => ({ value: g.id, label: g.title })),
          ]}
        />
      </div>

      {visibleProjects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="size-8" />}
          title="还没有行动项目"
          description="点击「新建项目」，将近期要推进的事项组织在一起并关联待办任务。"
          action={
            <Button size="sm" variant="accent" onClick={() => setCreateOpen(true)}>
              <Plus className="size-3.5" /> 新建项目
            </Button>
          }
        />
      ) : viewMode === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleProjects.map((project) => {
            const meta = PROJECT_STATUS_META[project.status];
            return (
              <Link
                key={project.id}
                href={`/projects/${project.id}`}
                className="surface-card group flex flex-col justify-between p-5 transition-colors hover:border-line-strong"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: project.color }}
                      />
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                          meta.toneClass,
                        )}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <ArrowUpRight className="size-4 text-muted/50 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink" />
                  </div>

                  <h2 className="mt-3 text-base font-semibold tracking-tight text-ink group-hover:text-[var(--accent)]">
                    {project.title}
                  </h2>
                  {project.description ? (
                    <MarkdownContent
                      content={project.description}
                      compact
                      disableLinks
                      className="mt-1"
                    />
                  ) : null}

                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] text-muted">
                    {project.area ? (
                      <span className="rounded-full border border-line bg-surface-2/60 px-2 py-0.5">
                        {project.area.name}
                      </span>
                    ) : null}
                    {project.goal ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2/60 px-2 py-0.5">
                        <Target className="size-2.5" />
                        <span className="max-w-[140px] truncate">{project.goal.title}</span>
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="mt-4 space-y-2 border-t border-line/70 pt-3">
                  <div className="flex items-center justify-between text-xs text-muted">
                    <span className="font-mono tabular-nums">
                      任务 {project.taskStats.done}/{project.taskStats.total}
                    </span>
                    <span className="font-mono font-medium tabular-nums text-ink">
                      {project.taskStats.progress}%
                    </span>
                  </div>
                  <Progress value={project.taskStats.progress} max={100} />
                  {(project.startDate || project.dueDate) ? (
                    <p className="font-mono text-[11px] text-muted">
                      {project.startDate && project.dueDate
                        ? `${project.startDate} → ${project.dueDate}`
                        : project.dueDate
                          ? `截止 ${project.dueDate}`
                          : `开始 ${project.startDate}`}
                    </p>
                  ) : null}
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {BOARD_COLUMNS.map((colStatus) => {
            const colProjects = visibleProjects.filter((p) => p.status === colStatus);
            const isOver = dragOverCol === colStatus;
            const meta = PROJECT_STATUS_META[colStatus];

            return (
              <section
                key={colStatus}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverCol !== colStatus) setDragOverCol(colStatus);
                }}
                onDragLeave={() => {
                  if (dragOverCol === colStatus) setDragOverCol(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverCol(null);
                  const pid = e.dataTransfer.getData("text/project-id");
                  if (pid) void changeStatus(pid, colStatus);
                }}
                className={cn(
                  "surface-card flex min-h-[340px] flex-col p-4 transition-colors",
                  isOver && "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_6%,var(--surface))]",
                )}
              >
                <header className="flex items-center justify-between border-b border-line pb-3">
                  <span className={cn("rounded-full border px-2.5 py-0.5 text-xs font-medium", meta.toneClass)}>
                    {meta.label}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-muted">
                    {colProjects.length}
                  </span>
                </header>

                <ul className="mt-3 flex-1 space-y-2.5">
                  {colProjects.map((project) => (
                    <li
                      key={project.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData("text/project-id", project.id)}
                    >
                      <Link
                        href={`/projects/${project.id}`}
                        className="block space-y-2 rounded-xl border border-line bg-surface-2/40 p-3 transition-colors hover:border-line-strong"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="size-2 shrink-0 rounded-full"
                            style={{ backgroundColor: project.color }}
                          />
                          <span className="truncate text-sm font-medium text-ink">
                            {project.title}
                          </span>
                        </div>
                        <Progress value={project.taskStats.progress} max={100} />
                        <div className="flex items-center justify-between font-mono text-[11px] text-muted">
                          <span>
                            {project.taskStats.done}/{project.taskStats.total} 项
                          </span>
                          <span>{project.taskStats.progress}%</span>
                        </div>
                      </Link>
                    </li>
                  ))}
                  {colProjects.length === 0 ? (
                    <li className="py-10 text-center text-xs text-muted">拖拽项目卡片到此处</li>
                  ) : null}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent title="新建项目" className="max-w-2xl">
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-1.5">
              <Label>项目名称</Label>
              <Input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：上线个人工作台 M2"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>专注领域</Label>
                <Select
                  value={areaId}
                  onChange={setAreaId}
                  size="sm"
                  options={[
                    { value: "", label: "未分类" },
                    ...areas.map((a) => ({ value: a.id, label: a.name })),
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <Label>关联目标 OKR</Label>
                <Select
                  value={goalId}
                  onChange={setGoalId}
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
                  value={status}
                  onChange={(v) => setStatus(v as ProjectStatus)}
                  size="sm"
                  options={[
                    { value: "planned", label: "规划中" },
                    { value: "active", label: "推进中" },
                    { value: "on_hold", label: "搁置" },
                    { value: "completed", label: "已完成" },
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <Label>开始日期</Label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    const v = e.target.value;
                    setStartDate(v);
                    if (v && dueDate && v > dueDate) setDueDate(v);
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label>截止日期</Label>
                <Input
                  type="date"
                  value={dueDate}
                  onChange={(e) => {
                    const v = e.target.value;
                    setDueDate(v);
                    if (v && startDate && v < startDate) setStartDate(v);
                  }}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>标识色</Label>
              <div className="flex items-center gap-2">
                {AREA_COLOR_PRESETS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setColor(c.value)}
                    title={c.label}
                    className={cn(
                      "size-5 rounded-full transition-transform",
                      color === c.value && "scale-110 ring-2 ring-ink ring-offset-2 ring-offset-surface",
                    )}
                    style={{ backgroundColor: c.value }}
                    aria-label={c.label}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>项目说明（支持 Markdown，可选）</Label>
              <TaskMarkdownEditor
                value={description}
                onChange={setDescription}
                initialMode="edit"
                rows={5}
                minHeightClass="min-h-[120px]"
                placeholder="写下目标产出、验收标准或参考资料（支持 Markdown）…"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                取消
              </Button>
              <Button
                type="submit"
                size="sm"
                variant="accent"
                loading={creating}
                disabled={!title.trim()}
              >
                创建项目
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
