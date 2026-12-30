"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  Copy,
  Kanban,
  LayoutGrid,
  ListChecks,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { TaskPriority, TaskStatus } from "@/db/schema";
import { apiFetch, jsonBody } from "@/lib/client-api";
import {
  DEFAULT_TASK_CALENDAR_PREFS,
  normalizeTaskCalendarPrefs,
  type TaskCalendarPrefs,
} from "@/lib/task-calendar-prefs";
import { DEFAULT_TASK_CATEGORIES, type TaskCategoryOption } from "@/lib/task-categories";
import { Button } from "@/components/ui/button";
import { useContextMenu } from "@/components/ui/context-menu";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { todayISO } from "@/lib/utils";
import { CalendarView } from "./calendar-view";
import type { TaskCreatePayload, TaskSavePatch } from "./task-notion-modal";

const BoardView = dynamic(() => import("./board-view").then((m) => m.BoardView), {
  ssr: false,
  loading: () => <div className="surface-card h-72 animate-pulse" />,
});

const ListView = dynamic(() => import("./list-view").then((m) => m.ListView), {
  ssr: false,
  loading: () => <div className="surface-card h-72 animate-pulse" />,
});

const QuadrantView = dynamic(() => import("./quadrant-view").then((m) => m.QuadrantView), {
  ssr: false,
  loading: () => <div className="surface-card h-72 animate-pulse" />,
});

const TaskNotionModal = dynamic(
  () => import("./task-notion-modal").then((m) => m.TaskNotionModal),
  { ssr: false },
);
import {
  addDaysYmd,
  combineDateAndTimeIso,
  diffDaysYmd,
  getTaskDateSpan,
  serializeTask,
  type TaskItem,
  type TaskSubtaskItem,
  type TaskViewMode,
} from "./types";

const VIEW_MODES: TaskViewMode[] = ["calendar", "list", "quadrant", "board"];

export function TaskWorkspace({
  initialTasks,
  initialView,
  initialHasMoreHistory = false,
  initialCategories = DEFAULT_TASK_CATEGORIES,
  initialCalendarPrefs = DEFAULT_TASK_CALENDAR_PREFS,
  projectOptions = [],
  goalOptions = [],
}: {
  initialTasks: TaskItem[];
  initialView: TaskViewMode;
  initialHasMoreHistory?: boolean;
  initialCategories?: TaskCategoryOption[];
  initialCalendarPrefs?: TaskCalendarPrefs;
  projectOptions?: Array<{ id: string; title: string; goalId: string | null }>;
  goalOptions?: Array<{ id: string; title: string }>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [tasks, setTasks] = useState<TaskItem[]>(initialTasks);
  const [categories, setCategories] = useState<TaskCategoryOption[]>(initialCategories);
  const [calendarPrefs, setCalendarPrefs] = useState<TaskCalendarPrefs>(initialCalendarPrefs);
  const [prefsSaveState, setPrefsSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const prefsSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefsSaveSeqRef = useRef(0);
  const [hasMoreHistory, setHasMoreHistory] = useState(initialHasMoreHistory);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [view, setView] = useState<TaskViewMode>(initialView);
  const [query, setQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [projectFilter, setProjectFilter] = useState<string>("");
  const [quickTitle, setQuickTitle] = useState("");
  const [quickStartDate, setQuickStartDate] = useState(todayISO());
  const [quickDueDate, setQuickDueDate] = useState(todayISO());
  const [quickPriority, setQuickPriority] = useState<TaskPriority>("p2");
  const [creating, setCreating] = useState(false);

  const [hasOpenedModal, setHasOpenedModal] = useState(false);
  const { openContextMenu } = useContextMenu();
  const [pendingDeleteTask, setPendingDeleteTask] = useState<TaskItem | null>(null);
  const [deletingTask, setDeletingTask] = useState(false);
  const [notionModal, setNotionModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    taskId?: string;
    startDate?: string;
    dueDate?: string;
    hour?: number;
  }>({ open: false, mode: "create" });

  const editingTask = useMemo(
    () => (notionModal.mode === "edit" && notionModal.taskId ? tasks.find((t) => t.id === notionModal.taskId) ?? null : null),
    [notionModal.mode, notionModal.taskId, tasks],
  );

  async function handleUpdateCategories(next: TaskCategoryOption[]) {
    const prev = categories;
    setCategories(next);
    try {
      const saved = await apiFetch<TaskCategoryOption[]>("/api/tasks/categories", {
        method: "PUT",
        ...jsonBody({ categories: next }),
      });
      setCategories(saved);
    } catch (error) {
      setCategories(prev);
      toast.error(error instanceof Error ? error.message : "保存待办类型失败");
      throw error;
    }
  }

  useEffect(() => {
    return () => {
      if (prefsSaveTimerRef.current) clearTimeout(prefsSaveTimerRef.current);
    };
  }, []);

  async function persistCalendarPrefs(next: TaskCalendarPrefs, seq: number) {
    try {
      const saved = await apiFetch<TaskCalendarPrefs>("/api/tasks/calendar-prefs", {
        method: "PUT",
        ...jsonBody(next),
      });
      if (prefsSaveSeqRef.current === seq) {
        setCalendarPrefs(saved);
        setPrefsSaveState("saved");
      }
    } catch (error) {
      if (prefsSaveSeqRef.current === seq) {
        setPrefsSaveState("idle");
      }
      toast.error(error instanceof Error ? error.message : "保存日历配置失败");
    }
  }

  function updateCalendarPrefs(patch: Partial<TaskCalendarPrefs>) {
    const next = normalizeTaskCalendarPrefs({ ...calendarPrefs, ...patch });
    setCalendarPrefs(next);
    setPrefsSaveState("saving");
    const seq = ++prefsSaveSeqRef.current;
    if (prefsSaveTimerRef.current) {
      clearTimeout(prefsSaveTimerRef.current);
    }
    prefsSaveTimerRef.current = setTimeout(() => {
      prefsSaveTimerRef.current = null;
      void persistCalendarPrefs(next, seq);
    }, 350);
  }

  function resetCalendarPrefs() {
    const next = { ...DEFAULT_TASK_CALENDAR_PREFS };
    setCalendarPrefs(next);
    setPrefsSaveState("saving");
    const seq = ++prefsSaveSeqRef.current;
    if (prefsSaveTimerRef.current) {
      clearTimeout(prefsSaveTimerRef.current);
      prefsSaveTimerRef.current = null;
    }
    void persistCalendarPrefs(next, seq);
  }

  async function loadAllHistory() {
    if (loadingHistory || !hasMoreHistory) return;
    setLoadingHistory(true);
    try {
      const allRows = await apiFetch<Parameters<typeof serializeTask>[0][]>("/api/tasks");
      setTasks(allRows.map(serializeTask));
      setHasMoreHistory(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载历史任务失败");
    } finally {
      setLoadingHistory(false);
    }
  }

  const categoryFilterOptions = useMemo(() => {
    const names = new Set<string>(categories.map((c) => c.name));
    for (const task of tasks) {
      for (const tag of task.tags) names.add(tag);
    }
    return [
      { value: "", label: "全部类型" },
      ...[...names].map((name) => ({ value: name, label: name })),
    ];
  }, [categories, tasks]);

  const visibleTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((task) => {
      if (priorityFilter && task.priority !== priorityFilter) return false;
      if (categoryFilter && !task.tags.includes(categoryFilter)) return false;
      if (projectFilter && task.projectId !== projectFilter) return false;
      if (!q) return true;
      return (
        task.title.toLowerCase().includes(q) ||
        (task.description?.toLowerCase().includes(q) ?? false) ||
        task.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [categoryFilter, priorityFilter, projectFilter, query, tasks]);

  const openCount = useMemo(
    () => tasks.filter((t) => t.status === "todo" || t.status === "in_progress").length,
    [tasks],
  );

  function switchView(nextView: string) {
    if (!VIEW_MODES.includes(nextView as TaskViewMode)) return;
    const typed = nextView as TaskViewMode;
    setView(typed);
    const params = new URLSearchParams(searchParams.toString());
    params.set("view", typed);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  async function createTask(payload: TaskCreatePayload) {
    const created = await apiFetch<TaskItem>("/api/tasks", {
      method: "POST",
      ...jsonBody(payload),
    });
    const serialized = serializeTask(created as unknown as Parameters<typeof serializeTask>[0]);
    setTasks((prev) => [serialized, ...prev]);
    toast.success("已添加任务");
    router.refresh();
  }

  async function handleQuickAdd(event: React.FormEvent) {
    event.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;
    setCreating(true);
    try {
      const start = quickStartDate || null;
      const due = quickDueDate || start;
      await createTask({
        title,
        startDate: start,
        dueDate: due,
        priority: quickPriority,
      });
      setQuickTitle("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加失败");
    } finally {
      setCreating(false);
    }
  }

  async function handlePatch(taskId: string, patch: TaskSavePatch) {
    try {
      const result = await apiFetch<{ task: TaskItem; nextTask: TaskItem | null }>(`/api/tasks/${taskId}`, {
        method: "PATCH",
        ...jsonBody(patch),
      });
      const updated = serializeTask(result.task as unknown as Parameters<typeof serializeTask>[0]);
      setTasks((prev) => {
        const nextList = prev.map((t) => (t.id === taskId ? updated : t));
        if (result.nextTask) {
          const spawned = serializeTask(result.nextTask as unknown as Parameters<typeof serializeTask>[0]);
          return [spawned, ...nextList];
        }
        return nextList;
      });
      if (result.nextTask) {
        toast.success(`已完成并生成下期任务（${result.nextTask.dueDate ?? ""}）`);
      }
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新失败");
    }
  }

  async function handleToggleDone(task: TaskItem) {
    const nextStatus: TaskStatus = task.status === "done" ? "todo" : "done";
    await handlePatch(task.id, { status: nextStatus });
  }

  async function handleUpdateDateRange(taskId: string, startDate: string, dueDate: string) {
    const prevTasks = tasks;
    setTasks((curr) =>
      curr.map((t) => (t.id === taskId ? { ...t, startDate, dueDate } : t)),
    );
    try {
      const result = await apiFetch<{ task: TaskItem; nextTask: TaskItem | null }>(
        `/api/tasks/${taskId}`,
        {
          method: "PATCH",
          ...jsonBody({ startDate, dueDate }),
        },
      );
      const updated = serializeTask(result.task as unknown as Parameters<typeof serializeTask>[0]);
      setTasks((curr) => curr.map((t) => (t.id === taskId ? updated : t)));
      toast.success(
        startDate === dueDate
          ? `已调整至 ${startDate}`
          : `已调整日期范围：${startDate.slice(5)} → ${dueDate.slice(5)}`,
      );
      router.refresh();
    } catch (error) {
      setTasks(prevTasks);
      toast.error(error instanceof Error ? error.message : "更新日期范围失败");
    }
  }

  async function handleReschedule(
    taskId: string,
    targetDate: string,
    targetHour?: number,
    originDate?: string,
  ) {
    const targetTask = tasks.find((t) => t.id === taskId);
    if (targetHour !== undefined) {
      const hmStart = `${String(targetHour).padStart(2, "0")}:00`;
      const hmEnd = `${String(Math.min(23, targetHour + 1)).padStart(2, "0")}:00`;
      await handlePatch(taskId, {
        startDate: targetDate,
        dueDate: targetDate,
        isAllDay: false,
        startAt: combineDateAndTimeIso(targetDate, hmStart),
        endAt: combineDateAndTimeIso(targetDate, hmEnd),
      });
      return;
    }

    const span = targetTask ? getTaskDateSpan(targetTask) : null;
    if (span) {
      const base = originDate || span.start;
      const delta = diffDaysYmd(base, targetDate);
      const nextStart = addDaysYmd(span.start, delta);
      const nextDue = addDaysYmd(span.end, delta);
      const shiftIso = (iso: string | null) => {
        if (!iso) return undefined;
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return undefined;
        return new Date(d.getTime() + delta * 86_400_000).toISOString();
      };
      await handlePatch(taskId, {
        startDate: nextStart,
        dueDate: nextDue,
        ...(targetTask && !targetTask.isAllDay && targetTask.startAt
          ? { startAt: shiftIso(targetTask.startAt), endAt: shiftIso(targetTask.endAt) }
          : {}),
      });
    } else {
      await handlePatch(taskId, { startDate: targetDate, dueDate: targetDate });
    }
  }

  async function handleDelete(taskId: string) {
    try {
      await apiFetch(`/api/tasks/${taskId}`, { method: "DELETE" });
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      toast.success("任务已删除");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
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
      const updated = await apiFetch<TaskSubtaskItem>(`/api/tasks/${taskId}/subtasks/${subtaskId}`, {
        method: "PATCH",
        ...jsonBody({ completed }),
      });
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

  function openDateCreateModal(dueDate?: string, hour?: number) {
    const baseDate = dueDate || todayISO();
    setHasOpenedModal(true);
    setNotionModal({
      open: true,
      mode: "create",
      startDate: baseDate,
      dueDate: baseDate,
      hour,
    });
  }

  function openEditModal(task: TaskItem) {
    setHasOpenedModal(true);
    setNotionModal({
      open: true,
      mode: "edit",
      taskId: task.id,
    });
  }

  function handleTaskContextMenu(event: React.MouseEvent, task: TaskItem) {
    const today = todayISO();
    const done = task.status === "done";
    const isTodayTask = task.startDate === today && task.dueDate === today;

    openContextMenu(event, {
      title: task.title,
      items: [
        {
          type: "item",
          label: "编辑详情",
          icon: <Pencil />,
          onSelect: () => openEditModal(task),
        },
        {
          type: "item",
          label: done ? "标为未完成" : "标记已完成",
          icon: done ? (
            <RotateCcw />
          ) : (
            <CheckCircle2 className="text-[var(--apple-green)]" />
          ),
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
              if (task.priority !== p) void handlePatch(task.id, { priority: p });
            },
          })),
        },
        ...(!isTodayTask
          ? [
              {
                type: "item" as const,
                label: "安排到今天",
                icon: <CalendarCheck2 />,
                onSelect: () => void handlePatch(task.id, { startDate: today, dueDate: today }),
              },
            ]
          : []),
        {
          type: "item",
          label: "复制标题",
          icon: <Copy />,
          onSelect: () => {
            void navigator.clipboard.writeText(task.title);
            toast.success("已复制待办标题");
          },
        },
        { type: "separator" },
        {
          type: "item",
          label: "删除待办",
          icon: <Trash2 />,
          danger: true,
          onSelect: () => setPendingDeleteTask(task),
        },
      ],
    });
  }

  function handleDayContextMenu(
    event: React.MouseEvent,
    ymd: string,
    switchToDay: () => void,
  ) {
    openContextMenu(event, {
      title: ymd,
      items: [
        {
          type: "item",
          label: "在此日期新建待办",
          icon: <Plus />,
          onSelect: () => openDateCreateModal(ymd),
        },
        {
          type: "item",
          label: "查看当日视图",
          icon: <CalendarDays />,
          onSelect: switchToDay,
        },
      ],
    });
  }

  async function confirmContextDelete() {
    if (!pendingDeleteTask || deletingTask) return;
    const target = pendingDeleteTask;
    setDeletingTask(true);
    try {
      await handleDelete(target.id);
      if (notionModal.mode === "edit" && notionModal.taskId === target.id) {
        setNotionModal((prev) => ({ ...prev, open: false }));
      }
      setPendingDeleteTask(null);
    } finally {
      setDeletingTask(false);
    }
  }

  return (
    <div data-section="tasks" className="fade-up space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="display text-3xl leading-[1.1] sm:text-[2.5rem]">日历待办规划</h1>
          <p className="mt-2 text-sm text-muted">
            {openCount} 项进行中 · 点击日期或新建待办打开详情页，支持多选类型、Markdown 正文与拖拽跨天改期。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Tabs variant="segmented" size="md" value={view} onValueChange={switchView}>
            <TabsList>
              <TabsTrigger value="calendar">
                <CalendarDays /> 日历
              </TabsTrigger>
              <TabsTrigger value="list">
                <ListChecks /> 清单
              </TabsTrigger>
              <TabsTrigger value="quadrant">
                <LayoutGrid /> 四象限
              </TabsTrigger>
              <TabsTrigger value="board">
                <Kanban /> 看板
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <Button type="button" size="sm" variant="accent" onClick={() => openDateCreateModal()}>
            <Plus className="size-3.5" /> 新建待办
          </Button>
        </div>
      </header>

      <div className="surface-card flex flex-col gap-3 p-3.5 lg:flex-row lg:items-center lg:justify-between">
        <form onSubmit={handleQuickAdd} className="flex flex-1 flex-wrap items-center gap-2">
          <div className="min-w-[180px] flex-1">
            <Input
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="快速添加一条待办后按回车…"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <Input
              type="date"
              value={quickStartDate}
              onChange={(e) => {
                const nextStart = e.target.value;
                setQuickStartDate(nextStart);
                if (nextStart && (!quickDueDate || nextStart > quickDueDate)) {
                  setQuickDueDate(nextStart);
                }
              }}
              className="w-[138px]"
              aria-label="开始日期"
              title="开始日期"
            />
            <span className="text-xs text-muted">→</span>
            <Input
              type="date"
              value={quickDueDate}
              onChange={(e) => {
                const nextDue = e.target.value;
                setQuickDueDate(nextDue);
                if (nextDue && quickStartDate && nextDue < quickStartDate) {
                  setQuickStartDate(nextDue);
                }
              }}
              className="w-[138px]"
              aria-label="截止日期"
              title="截止日期"
            />
          </div>
          <Select
            value={quickPriority}
            onChange={(v) => setQuickPriority(v as TaskPriority)}
            size="sm"
            className="w-[126px]"
            aria-label="任务优先级"
            options={[
              { value: "p1", label: "P1 紧急" },
              { value: "p2", label: "P2 重要" },
              { value: "p3", label: "P3 一般" },
              { value: "p4", label: "P4 延后" },
            ]}
          />
          <Button type="submit" size="sm" variant="accent" loading={creating} disabled={!quickTitle.trim()}>
            <Plus className="size-3.5" /> 添加
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2.5 lg:border-l lg:border-t-0 lg:pl-3 lg:pt-0">
          <div className="relative min-w-[140px] flex-1 lg:w-[160px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-3.5 -translate-y-1/2 text-muted" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="筛选任务…"
              className="h-8 pl-8 text-xs"
            />
          </div>
          <Select
            value={categoryFilter}
            onChange={setCategoryFilter}
            size="sm"
            className="w-[116px]"
            aria-label="按待办类型筛选"
            options={categoryFilterOptions}
          />
          <Select
            value={priorityFilter}
            onChange={setPriorityFilter}
            size="sm"
            className="w-[112px]"
            aria-label="按优先级筛选"
            options={[
              { value: "", label: "全部优先级" },
              { value: "p1", label: "仅 P1" },
              { value: "p2", label: "仅 P2" },
              { value: "p3", label: "仅 P3" },
              { value: "p4", label: "仅 P4" },
            ]}
          />
          {projectOptions.length > 0 ? (
            <Select
              value={projectFilter}
              onChange={setProjectFilter}
              size="sm"
              className="w-[128px]"
              aria-label="按项目筛选"
              options={[
                { value: "", label: "全部项目" },
                ...projectOptions.map((p) => ({ value: p.id, label: p.title })),
              ]}
            />
          ) : null}
        </div>
      </div>

      {view === "calendar" ? (
        <CalendarView
          tasks={visibleTasks}
          categories={categories}
          prefs={calendarPrefs}
          prefsSaveState={prefsSaveState}
          onChangePrefs={updateCalendarPrefs}
          onResetPrefs={resetCalendarPrefs}
          onSelectTask={openEditModal}
          onToggleDone={(t) => void handleToggleDone(t)}
          onContextMenuTask={handleTaskContextMenu}
          onContextMenuDay={handleDayContextMenu}
          onQuickCreateForDate={openDateCreateModal}
          onReschedule={(id, date, hour, origin) => void handleReschedule(id, date, hour, origin)}
          onUpdateDateRange={(id, start, due) => void handleUpdateDateRange(id, start, due)}
        />
      ) : null}

      {view === "list" ? (
        <ListView
          tasks={visibleTasks}
          categories={categories}
          onSelectTask={openEditModal}
          onToggleDone={(t) => void handleToggleDone(t)}
          onContextMenuTask={handleTaskContextMenu}
        />
      ) : null}

      {view === "quadrant" ? (
        <QuadrantView
          tasks={visibleTasks}
          onSelectTask={openEditModal}
          onToggleDone={(t) => void handleToggleDone(t)}
          onContextMenuTask={handleTaskContextMenu}
          onChangePriority={(id, priority) => void handlePatch(id, { priority })}
          onInlineCreate={async (title, priority) => {
            const today = todayISO();
            await createTask({ title, priority, startDate: today, dueDate: today });
          }}
        />
      ) : null}

      {view === "board" ? (
        <BoardView
          tasks={visibleTasks}
          categories={categories}
          onSelectTask={openEditModal}
          onToggleDone={(t) => void handleToggleDone(t)}
          onContextMenuTask={handleTaskContextMenu}
          onChangeStatus={(id, status) => void handlePatch(id, { status })}
          onInlineCreate={async (title, status) => {
            const today = todayISO();
            await createTask({ title, status, startDate: today, dueDate: today });
          }}
        />
      ) : null}

      {hasMoreHistory ? (
        <div className="flex justify-center pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={loadingHistory}
            onClick={() => void loadAllHistory()}
          >
            加载全部历史已完成任务
          </Button>
        </div>
      ) : null}

      {hasOpenedModal ? (
        <TaskNotionModal
          open={notionModal.open}
          onOpenChange={(open) => setNotionModal((prev) => ({ ...prev, open }))}
          mode={notionModal.mode}
          task={editingTask}
          initialStartDate={notionModal.startDate}
          initialDueDate={notionModal.dueDate}
          initialHour={notionModal.hour}
          categories={categories}
          onUpdateCategories={handleUpdateCategories}
          projectOptions={projectOptions}
          goalOptions={goalOptions}
          onCreate={createTask}
          onSave={handlePatch}
          onDelete={handleDelete}
          onAddSubtask={handleAddSubtask}
          onToggleSubtask={handleToggleSubtask}
          onDeleteSubtask={handleDeleteSubtask}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingDeleteTask)}
        onOpenChange={(open) => {
          if (!open && !deletingTask) setPendingDeleteTask(null);
        }}
        title={pendingDeleteTask ? `确认删除「${pendingDeleteTask.title}」？` : "确认删除该待办？"}
        description="删除后无法恢复，其子任务也会一并清除。"
        loading={deletingTask}
        onConfirm={() => void confirmContextDelete()}
      />
    </div>
  );
}
