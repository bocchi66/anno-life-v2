"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Compass,
  Edit3,
  FolderKanban,
  Layers,
  Plus,
  Target,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { GoalStatus } from "@/db/schema";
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
import { apiFetch, jsonBody } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import {
  AREA_COLOR_PRESETS,
  GOAL_STATUS_META,
  computeKeyResultPercent,
  formatGoalProjectDateRange,
  type FocusAreaItem,
  type GoalItem,
  type KeyResultItem,
} from "./types";

const STATUS_TABS: Array<{ key: "all" | GoalStatus; label: string }> = [
  { key: "all", label: "全部" },
  { key: "active", label: "进行中" },
  { key: "completed", label: "已达成" },
  { key: "paused", label: "已暂停" },
];

export function GoalsWorkspace({
  initialAreas,
  initialGoals,
  projectCountTotal,
}: {
  initialAreas: FocusAreaItem[];
  initialGoals: GoalItem[];
  projectCountTotal: number;
}) {
  const router = useRouter();
  const { openContextMenu } = useContextMenu();
  const [areas, setAreas] = useState<FocusAreaItem[]>(initialAreas);
  const [goals, setGoals] = useState<GoalItem[]>(initialGoals);
  const [areaFilter, setAreaFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | GoalStatus>("all");

  // Goal create/edit dialog
  const [goalDialogOpen, setGoalDialogOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<GoalItem | null>(null);
  const [goalTitle, setGoalTitle] = useState("");
  const [goalDesc, setGoalDesc] = useState("");
  const [goalAreaId, setGoalAreaId] = useState("");
  const [goalStatus, setGoalStatus] = useState<GoalStatus>("active");
  const [goalTimeframe, setGoalTimeframe] = useState("");
  const [goalStartDate, setGoalStartDate] = useState("");
  const [goalTargetDate, setGoalTargetDate] = useState("");
  const [goalIsLongTerm, setGoalIsLongTerm] = useState(false);
  const [goalProgress, setGoalProgress] = useState("0");
  const [savingGoal, setSavingGoal] = useState(false);
  const [deletingGoal, setDeletingGoal] = useState<GoalItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Focus Area manager dialog
  const [areaDialogOpen, setAreaDialogOpen] = useState(false);
  const [areaName, setAreaName] = useState("");
  const [areaDesc, setAreaDesc] = useState("");
  const [areaColor, setAreaColor] = useState<string>("#007AFF");
  const [savingArea, setSavingArea] = useState(false);
  const [editingAreaId, setEditingAreaId] = useState<string | null>(null);
  const [editAreaName, setEditAreaName] = useState("");
  const [editAreaDesc, setEditAreaDesc] = useState("");
  const [editAreaColor, setEditAreaColor] = useState<string>("#007AFF");
  const [updatingArea, setUpdatingArea] = useState(false);

  // Inline KR creation per goal card
  const [addingKrGoalId, setAddingKrGoalId] = useState<string | null>(null);
  const [krTitle, setKrTitle] = useState("");
  const [krStart, setKrStart] = useState("0");
  const [krCurrent, setKrCurrent] = useState("0");
  const [krTarget, setKrTarget] = useState("100");
  const [krUnit, setKrUnit] = useState("%");
  const [savingKr, setSavingKr] = useState(false);
  const [editingKrId, setEditingKrId] = useState<string | null>(null);
  const [editingKrVal, setEditingKrVal] = useState("");

  const visibleGoals = useMemo(() => {
    return goals.filter((goal) => {
      if (areaFilter !== "all" && goal.areaId !== areaFilter) return false;
      if (statusFilter !== "all" && goal.status !== statusFilter) return false;
      return true;
    });
  }, [areaFilter, goals, statusFilter]);

  const activeGoals = useMemo(
    () => goals.filter((g) => g.status === "active"),
    [goals],
  );
  const avgProgress = useMemo(() => {
    if (activeGoals.length === 0) return 0;
    return Math.round(
      activeGoals.reduce((sum, g) => sum + g.progress, 0) / activeGoals.length,
    );
  }, [activeGoals]);
  const totalKrCount = useMemo(
    () => goals.reduce((sum, g) => sum + g.keyResults.length, 0),
    [goals],
  );

  function openNewGoal() {
    setEditingGoal(null);
    setGoalTitle("");
    setGoalDesc("");
    setGoalAreaId(areaFilter !== "all" ? areaFilter : "");
    setGoalStatus("active");
    setGoalTimeframe(`${new Date().getFullYear()}-Q${Math.floor(new Date().getMonth() / 3) + 1}`);
    setGoalStartDate("");
    setGoalTargetDate("");
    setGoalIsLongTerm(false);
    setGoalProgress("0");
    setGoalDialogOpen(true);
  }

  function openEditGoal(goal: GoalItem) {
    setEditingGoal(goal);
    setGoalTitle(goal.title);
    setGoalDesc(goal.description ?? "");
    setGoalAreaId(goal.areaId ?? "");
    setGoalStatus(goal.status);
    setGoalTimeframe(goal.timeframe ?? "");
    setGoalStartDate(goal.startDate ?? "");
    setGoalTargetDate(goal.targetDate ?? "");
    setGoalIsLongTerm(Boolean(goal.isLongTerm));
    setGoalProgress(String(goal.progress));
    setGoalDialogOpen(true);
  }

  async function submitGoal(event: React.FormEvent) {
    event.preventDefault();
    if (!goalTitle.trim()) return;
    setSavingGoal(true);
    try {
      const payload = {
        title: goalTitle.trim(),
        description: goalDesc.trim() || null,
        areaId: goalAreaId || null,
        status: goalStatus,
        timeframe: goalTimeframe.trim() || null,
        startDate: goalStartDate || null,
        targetDate: goalIsLongTerm ? null : goalTargetDate || null,
        isLongTerm: goalIsLongTerm,
        ...(editingGoal && editingGoal.keyResults.length > 0
          ? {}
          : { progress: Math.min(100, Math.max(0, Math.round(Number(goalProgress) || 0))) }),
      };

      if (editingGoal) {
        const updated = await apiFetch<GoalItem>(`/api/goals/${editingGoal.id}`, {
          method: "PATCH",
          ...jsonBody(payload),
        });
        setGoals((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
        toast.success("目标已更新");
      } else {
        const created = await apiFetch<GoalItem>("/api/goals", {
          method: "POST",
          ...jsonBody(payload),
        });
        setGoals((prev) => [created, ...prev]);
        toast.success("目标已创建");
      }
      setGoalDialogOpen(false);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存目标失败");
    } finally {
      setSavingGoal(false);
    }
  }

  async function confirmDeleteGoal() {
    if (!deletingGoal) return;
    setDeleteBusy(true);
    try {
      await apiFetch(`/api/goals/${deletingGoal.id}`, { method: "DELETE" });
      setGoals((prev) => prev.filter((g) => g.id !== deletingGoal.id));
      setDeletingGoal(null);
      toast.success("目标已删除");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleteBusy(false);
    }
  }

  async function createFocusArea(event: React.FormEvent) {
    event.preventDefault();
    if (!areaName.trim()) return;
    setSavingArea(true);
    try {
      const created = await apiFetch<FocusAreaItem>("/api/focus-areas", {
        method: "POST",
        ...jsonBody({
          name: areaName.trim(),
          description: areaDesc.trim() || null,
          color: areaColor,
        }),
      });
      setAreas((prev) => [...prev, created]);
      setAreaName("");
      setAreaDesc("");
      toast.success("专注领域已添加");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加专注领域失败");
    } finally {
      setSavingArea(false);
    }
  }

  function startEditFocusArea(area: FocusAreaItem) {
    setEditingAreaId(area.id);
    setEditAreaName(area.name);
    setEditAreaDesc(area.description ?? "");
    setEditAreaColor(area.color);
  }

  function cancelEditFocusArea() {
    setEditingAreaId(null);
  }

  async function updateFocusArea(event: React.FormEvent) {
    event.preventDefault();
    if (!editingAreaId || !editAreaName.trim()) return;
    setUpdatingArea(true);
    try {
      const updated = await apiFetch<FocusAreaItem>(`/api/focus-areas/${editingAreaId}`, {
        method: "PATCH",
        ...jsonBody({
          name: editAreaName.trim(),
          description: editAreaDesc.trim() || null,
          color: editAreaColor,
        }),
      });
      setAreas((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setGoals((prev) =>
        prev.map((g) => (g.areaId === updated.id ? { ...g, area: updated } : g)),
      );
      setEditingAreaId(null);
      toast.success("专注领域已更新");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新专注领域失败");
    } finally {
      setUpdatingArea(false);
    }
  }

  async function deleteFocusArea(id: string) {
    try {
      await apiFetch(`/api/focus-areas/${id}`, { method: "DELETE" });
      setAreas((prev) => prev.filter((a) => a.id !== id));
      setGoals((prev) =>
        prev.map((g) => (g.areaId === id ? { ...g, areaId: null, area: null } : g)),
      );
      if (editingAreaId === id) setEditingAreaId(null);
      if (areaFilter === id) setAreaFilter("all");
      toast.success("已移除专注领域");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    }
  }

  async function addKeyResult(goalId: string) {
    if (!krTitle.trim()) return;
    setSavingKr(true);
    try {
      const res = await apiFetch<{ keyResult: KeyResultItem; goal: GoalItem }>(
        `/api/goals/${goalId}/key-results`,
        {
          method: "POST",
          ...jsonBody({
            title: krTitle.trim(),
            startValue: Number(krStart) || 0,
            currentValue: Number(krCurrent) || 0,
            targetValue: Number(krTarget) || 100,
            unit: krUnit.trim() || "%",
          }),
        },
      );
      setGoals((prev) => prev.map((g) => (g.id === goalId ? res.goal : g)));
      setAddingKrGoalId(null);
      setKrTitle("");
      setKrStart("0");
      setKrCurrent("0");
      setKrTarget("100");
      setKrUnit("%");
      toast.success("已添加关键结果");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加关键结果失败");
    } finally {
      setSavingKr(false);
    }
  }

  async function updateKrValue(goalId: string, krId: string, nextValue: number) {
    try {
      const res = await apiFetch<{ keyResult: KeyResultItem; goal: GoalItem }>(
        `/api/goals/${goalId}/key-results/${krId}`,
        {
          method: "PATCH",
          ...jsonBody({ currentValue: nextValue }),
        },
      );
      setGoals((prev) => prev.map((g) => (g.id === goalId ? res.goal : g)));
      setEditingKrId(null);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新关键结果失败");
    }
  }

  async function quickUpdateGoalStatus(goal: GoalItem, nextStatus: GoalStatus) {
    if (goal.status === nextStatus) return;
    try {
      const updated = await apiFetch<GoalItem>(`/api/goals/${goal.id}`, {
        method: "PATCH",
        ...jsonBody({ status: nextStatus }),
      });
      setGoals((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
      toast.success(`目标已设为${GOAL_STATUS_META[nextStatus].label}`);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新目标状态失败");
    }
  }

  async function deleteKr(goalId: string, krId: string) {
    try {
      const res = await apiFetch<{ deleted: boolean; goal: GoalItem }>(
        `/api/goals/${goalId}/key-results/${krId}`,
        { method: "DELETE" },
      );
      setGoals((prev) => prev.map((g) => (g.id === goalId ? res.goal : g)));
      toast.success("已删除关键结果");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    }
  }

  return (
    <div className="fade-up space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="display text-3xl leading-[1.1] sm:text-[2.5rem]">目标力与 OKR</h1>
          <p className="mt-2 text-sm text-muted">
            以专注领域为骨架，用可衡量的关键结果（KR）与行动项目推进长期目标。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setAreaDialogOpen(true)}>
            <Layers className="size-3.5" />
            管理专注领域 ({areas.length})
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href="/projects">
              <FolderKanban className="size-3.5" />
              我的项目 ({projectCountTotal})
            </Link>
          </Button>
          <Button size="sm" variant="accent" onClick={openNewGoal}>
            <Plus className="size-3.5" />
            新建目标
          </Button>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SummaryTile label="进行中目标" value={activeGoals.length} unit="个" />
        <SummaryTile label="平均完成度" value={avgProgress} unit="%" />
        <SummaryTile label="关键结果 KR" value={totalKrCount} unit="条" />
        <SummaryTile label="关联项目" value={projectCountTotal} unit="个" href="/projects" />
      </section>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAreaFilter("all")}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              areaFilter === "all"
                ? "border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]"
                : "border-line bg-surface text-muted hover:text-ink",
            )}
          >
            全部领域
          </button>
          {areas.map((area) => {
            const active = areaFilter === area.id;
            return (
              <button
                key={area.id}
                type="button"
                onClick={() => setAreaFilter(area.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]"
                    : "border-line bg-surface text-muted hover:text-ink",
                )}
              >
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: area.color }}
                />
                {area.name}
              </button>
            );
          })}
        </div>

        <div data-surface="well" className="inline-flex self-start rounded-[var(--primitive-radius-control)] p-1">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              data-surface={statusFilter === tab.key ? "control" : undefined}
              className={cn(
                "rounded-[var(--primitive-radius-item)] px-2.5 py-1 text-xs font-medium transition-colors",
                statusFilter === tab.key ? "text-ink" : "text-muted hover:text-ink",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {visibleGoals.length === 0 ? (
        <EmptyState
          icon={<Target className="size-8" />}
          title="还没有设定目标"
          description="点击右上角「新建目标」，创建一个年度或季度 Objective 并拆解关键结果。"
          action={
            <Button size="sm" variant="accent" onClick={openNewGoal}>
              <Plus className="size-3.5" /> 新建第一个目标
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {visibleGoals.map((goal) => {
            const statusMeta = GOAL_STATUS_META[goal.status];
            const dateRangeLabel = formatGoalProjectDateRange(
              goal.startDate,
              goal.targetDate,
              goal.isLongTerm,
            );
            const isAddingKr = addingKrGoalId === goal.id;
            return (
              <article
                key={goal.id}
                onContextMenu={(e) => {
                  openContextMenu(e, {
                    title: goal.title,
                    items: [
                      {
                        type: "item",
                        label: "编辑目标",
                        icon: <Edit3 />,
                        onSelect: () => openEditGoal(goal),
                      },
                      {
                        type: "item",
                        label: "添加关键结果 (KR)",
                        icon: <Plus />,
                        onSelect: () => {
                          setAddingKrGoalId(goal.id);
                          setKrTitle("");
                        },
                      },
                      {
                        type: "pills",
                        label: "状态切换",
                        options: (["active", "completed", "paused"] as const).map((st) => ({
                          value: st,
                          label: GOAL_STATUS_META[st].label,
                          active: goal.status === st,
                          onSelect: () => void quickUpdateGoalStatus(goal, st),
                        })),
                      },
                      {
                        type: "item",
                        label: "查看关联项目",
                        icon: <FolderKanban />,
                        onSelect: () => router.push(`/projects?goalId=${goal.id}`),
                      },
                      { type: "separator" },
                      {
                        type: "item",
                        label: "删除目标",
                        icon: <Trash2 />,
                        danger: true,
                        onSelect: () => setDeletingGoal(goal),
                      },
                    ],
                  });
                }}
                className="surface-card flex flex-col justify-between p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {goal.area ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/60 px-2.5 py-0.5 text-[11px] font-medium text-ink-soft">
                            <span
                              className="size-1.5 rounded-full"
                              style={{ backgroundColor: goal.area.color }}
                            />
                            {goal.area.name}
                          </span>
                        ) : null}
                        {goal.timeframe ? (
                          <span className="text-xs tabular-nums text-muted">{goal.timeframe}</span>
                        ) : null}
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                            statusMeta.toneClass,
                          )}
                        >
                          {statusMeta.label}
                        </span>
                        {dateRangeLabel ? (
                          <span
                            className={cn(
                              "rounded-full border px-2 py-0.5 text-[11px] tabular-nums",
                              goal.isLongTerm
                                ? "border-[var(--primitive-info-border)] bg-[var(--primitive-info-surface)] font-medium text-[var(--apple-blue)]"
                                : "border-line bg-surface-2/50 text-muted",
                            )}
                          >
                            {dateRangeLabel}
                          </span>
                        ) : null}
                      </div>

                      <h2 className="text-lg font-semibold tracking-tight text-ink">
                        {goal.title}
                      </h2>
                      {goal.description ? (
                        <MarkdownContent content={goal.description} compact />
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditGoal(goal)}
                        className="grid size-7 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                        aria-label={`编辑目标 ${goal.title}`}
                      >
                        <Edit3 className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingGoal(goal)}
                        className="grid size-7 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-[var(--apple-red)]"
                        aria-label={`删除目标 ${goal.title}`}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted">
                        总体进度{goal.keyResults.length > 0 ? "（KR 加权）" : ""}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-ink">
                        {goal.progress}%
                      </span>
                    </div>
                    <Progress value={goal.progress} max={100} />
                  </div>

                  <div className="mt-4 space-y-2 border-t border-line pt-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-ink-soft">
                        关键结果 KR（{goal.keyResults.length}）
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAddingKrGoalId(isAddingKr ? null : goal.id);
                          setKrTitle("");
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                      >
                        <Plus className="size-3" />
                        {isAddingKr ? "取消" : "添加 KR"}
                      </button>
                    </div>

                    {goal.keyResults.length > 0 ? (
                      <ul className="space-y-2">
                        {goal.keyResults.map((kr) => {
                          const pct = computeKeyResultPercent(kr);
                          const isEditingThis = editingKrId === kr.id;
                          return (
                            <li
                              key={kr.id}
                              className="rounded-xl border border-line bg-surface-2/40 px-3 py-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink">
                                  {kr.title}
                                </span>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  {isEditingThis ? (
                                    <form
                                      onSubmit={(e) => {
                                        e.preventDefault();
                                        void updateKrValue(
                                          goal.id,
                                          kr.id,
                                          Number(editingKrVal) || 0,
                                        );
                                      }}
                                      className="flex items-center gap-1"
                                    >
                                      <input
                                        type="number"
                                        step="any"
                                        autoFocus
                                        value={editingKrVal}
                                        onChange={(e) => setEditingKrVal(e.target.value)}
                                        className="h-6 w-16 rounded border border-line bg-surface px-1.5 font-mono text-xs outline-none focus:border-[var(--accent)]"
                                      />
                                      <button
                                        type="submit"
                                        className="grid size-6 place-items-center rounded bg-[var(--accent)] text-white"
                                        aria-label="保存 KR 数值"
                                      >
                                        <Check className="size-3" />
                                      </button>
                                    </form>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingKrId(kr.id);
                                        setEditingKrVal(String(kr.currentValue));
                                      }}
                                      title="点击修改当前数值"
                                      className="rounded px-1.5 py-0.5 font-mono text-xs tabular-nums text-ink-soft hover:bg-surface-2"
                                    >
                                      {kr.currentValue} / {kr.targetValue} {kr.unit}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void updateKrValue(goal.id, kr.id, kr.currentValue + 1)
                                    }
                                    className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] text-muted transition-colors hover:border-line-strong hover:text-ink"
                                    title="+1"
                                  >
                                    +1
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void deleteKr(goal.id, kr.id)}
                                    className="text-muted/70 transition-colors hover:text-[var(--apple-red)]"
                                    aria-label="删除 KR"
                                  >
                                    <Trash2 className="size-3" />
                                  </button>
                                </div>
                              </div>
                              <div className="mt-1.5 flex items-center gap-2">
                                <Progress value={pct} max={100} className="flex-1" />
                                <span className="w-9 text-right font-mono text-[11px] tabular-nums text-muted">
                                  {pct}%
                                </span>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    ) : !isAddingKr ? (
                      <p className="text-xs text-muted/80">
                        暂无关键结果，可添加 KR 自动追踪目标完成度。
                      </p>
                    ) : null}

                    {isAddingKr ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void addKeyResult(goal.id);
                        }}
                        className="space-y-2 rounded-xl border border-dashed border-line-strong bg-surface-2/40 p-3"
                      >
                        <Input
                          autoFocus
                          value={krTitle}
                          onChange={(e) => setKrTitle(e.target.value)}
                          placeholder="关键结果，例如：读完 24 本书"
                        />
                        <div className="grid grid-cols-4 gap-2">
                          <Input
                            type="number"
                            step="any"
                            value={krStart}
                            onChange={(e) => setKrStart(e.target.value)}
                            placeholder="起点"
                            title="起始值"
                          />
                          <Input
                            type="number"
                            step="any"
                            value={krCurrent}
                            onChange={(e) => setKrCurrent(e.target.value)}
                            placeholder="当前"
                            title="当前值"
                          />
                          <Input
                            type="number"
                            step="any"
                            value={krTarget}
                            onChange={(e) => setKrTarget(e.target.value)}
                            placeholder="目标"
                            title="目标值"
                          />
                          <Input
                            value={krUnit}
                            onChange={(e) => setKrUnit(e.target.value)}
                            placeholder="单位"
                            title="单位"
                          />
                        </div>
                        <div className="flex justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setAddingKrGoalId(null)}
                          >
                            取消
                          </Button>
                          <Button
                            type="submit"
                            size="sm"
                            variant="accent"
                            loading={savingKr}
                            disabled={!krTitle.trim()}
                          >
                            保存 KR
                          </Button>
                        </div>
                      </form>
                    ) : null}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3 text-xs text-muted">
                  <div className="flex items-center gap-3 font-mono tabular-nums">
                    <Link
                      href={`/projects?goalId=${goal.id}`}
                      className="inline-flex items-center gap-1 hover:text-[var(--accent)]"
                    >
                      <FolderKanban className="size-3.5" />
                      {goal.projectCount} 个项目
                    </Link>
                    <span>
                      待办 {goal.taskDone}/{goal.taskTotal}
                    </span>
                  </div>
                  {goal.targetDate ? (
                    <span className="font-mono">截止 {goal.targetDate}</span>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Goal Create / Edit Modal */}
      <Dialog open={goalDialogOpen} onOpenChange={setGoalDialogOpen}>
        <DialogContent title={editingGoal ? "编辑目标" : "新建目标 OKR"} className="max-w-2xl">
          <form onSubmit={submitGoal} className="space-y-4">
            <div className="space-y-1.5">
              <Label>目标名称（Objective）</Label>
              <Input
                autoFocus
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
                placeholder="例如：建立稳定的阅读与知识输出节奏"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>专注领域</Label>
                <Select
                  value={goalAreaId}
                  onChange={setGoalAreaId}
                  size="sm"
                  options={[
                    { value: "", label: "未分类" },
                    ...areas.map((a) => ({ value: a.id, label: a.name })),
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <Label>状态</Label>
                <Select
                  value={goalStatus}
                  onChange={(v) => setGoalStatus(v as GoalStatus)}
                  size="sm"
                  options={[
                    { value: "active", label: "进行中" },
                    { value: "completed", label: "已达成" },
                    { value: "paused", label: "已暂停" },
                    { value: "archived", label: "已归档" },
                  ]}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>时间周期</Label>
                <Input
                  value={goalTimeframe}
                  onChange={(e) => setGoalTimeframe(e.target.value)}
                  placeholder="2026-Q4 / 2026"
                />
              </div>
              <div className="space-y-1.5">
                <Label>开始日期</Label>
                <Input
                  type="date"
                  value={goalStartDate}
                  onChange={(e) => {
                    const v = e.target.value;
                    setGoalStartDate(v);
                    if (!goalIsLongTerm && v && goalTargetDate && v > goalTargetDate) {
                      setGoalTargetDate(v);
                    }
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label>目标日期</Label>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !goalIsLongTerm;
                      setGoalIsLongTerm(next);
                      if (next) setGoalTargetDate("");
                    }}
                    aria-pressed={goalIsLongTerm}
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
                      goalIsLongTerm
                        ? "border-[var(--accent)] bg-[var(--primitive-info-surface)] text-[var(--accent)]"
                        : "border-line bg-surface-2/60 text-muted hover:text-ink",
                    )}
                  >
                    长期
                  </button>
                </div>
                {goalIsLongTerm ? (
                  <div className="flex h-9 items-center justify-center rounded-xl border border-dashed border-[var(--primitive-info-border)] bg-[var(--primitive-info-surface)]/45 px-3 text-xs font-medium text-[var(--accent)]">
                    长期进行（无固定截止日）
                  </div>
                ) : (
                  <Input
                    type="date"
                    value={goalTargetDate}
                    onChange={(e) => {
                      const v = e.target.value;
                      setGoalTargetDate(v);
                      if (v && goalStartDate && v < goalStartDate) setGoalStartDate(v);
                    }}
                  />
                )}
              </div>
            </div>

            {!editingGoal || editingGoal.keyResults.length === 0 ? (
              <div className="space-y-1.5">
                <Label>手动进度（0 - 100%，添加 KR 后将自动计算）</Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={goalProgress}
                  onChange={(e) => setGoalProgress(e.target.value)}
                />
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label>目标说明（支持 Markdown，可选）</Label>
              <TaskMarkdownEditor
                value={goalDesc}
                onChange={setGoalDesc}
                initialMode="edit"
                rows={5}
                minHeightClass="min-h-[120px]"
                entityType="goal"
                entityId={editingGoal?.id}
                placeholder="写下目标背景、衡量标准或行动思路（支持 Markdown、粘贴或拖拽图片）…"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setGoalDialogOpen(false)}
              >
                取消
              </Button>
              <Button
                type="submit"
                size="sm"
                variant="accent"
                loading={savingGoal}
                disabled={!goalTitle.trim()}
              >
                保存目标
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Focus Area Manager Modal */}
      <Dialog
        open={areaDialogOpen}
        onOpenChange={(open) => {
          setAreaDialogOpen(open);
          if (!open) setEditingAreaId(null);
        }}
      >
        <DialogContent title="管理专注领域">
          <div className="space-y-5">
            <form onSubmit={createFocusArea} className="space-y-3 rounded-xl border border-line bg-surface-2/40 p-3.5">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <Input
                  value={areaName}
                  onChange={(e) => setAreaName(e.target.value)}
                  placeholder="领域名称（如：健康）"
                />
                <Input
                  value={areaDesc}
                  onChange={(e) => setAreaDesc(e.target.value)}
                  placeholder="简短描述（可选）"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {AREA_COLOR_PRESETS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setAreaColor(c.value)}
                      title={c.label}
                      className={cn(
                        "size-5 rounded-full transition-transform",
                        areaColor === c.value && "scale-110 ring-2 ring-ink ring-offset-2 ring-offset-surface",
                      )}
                      style={{ backgroundColor: c.value }}
                      aria-label={c.label}
                    />
                  ))}
                </div>
                <Button
                  type="submit"
                  size="sm"
                  variant="accent"
                  loading={savingArea}
                  disabled={!areaName.trim()}
                >
                  <Plus className="size-3.5" /> 添加领域
                </Button>
              </div>
            </form>

            {areas.length > 0 ? (
              <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                {areas.map((area) =>
                  editingAreaId === area.id ? (
                    <li key={area.id} className="bg-surface-2/35 p-3">
                      <form
                        onSubmit={updateFocusArea}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            e.stopPropagation();
                            cancelEditFocusArea();
                          }
                        }}
                        className="space-y-2.5"
                      >
                        <div className="grid gap-2 sm:grid-cols-2">
                          <Input
                            autoFocus
                            value={editAreaName}
                            onChange={(e) => setEditAreaName(e.target.value)}
                            placeholder="领域名称（如：健康）"
                          />
                          <Input
                            value={editAreaDesc}
                            onChange={(e) => setEditAreaDesc(e.target.value)}
                            placeholder="简短描述（可选）"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            {AREA_COLOR_PRESETS.map((c) => (
                              <button
                                key={c.value}
                                type="button"
                                onClick={() => setEditAreaColor(c.value)}
                                title={c.label}
                                className={cn(
                                  "size-4.5 rounded-full transition-transform",
                                  editAreaColor === c.value &&
                                    "scale-110 ring-2 ring-ink ring-offset-2 ring-offset-surface",
                                )}
                                style={{ backgroundColor: c.value }}
                                aria-label={c.label}
                              />
                            ))}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={cancelEditFocusArea}
                            >
                              取消
                            </Button>
                            <Button
                              type="submit"
                              size="sm"
                              variant="accent"
                              loading={updatingArea}
                              disabled={!editAreaName.trim()}
                            >
                              <Check className="size-3.5" /> 保存
                            </Button>
                          </div>
                        </div>
                      </form>
                    </li>
                  ) : (
                    <li key={area.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="size-3 shrink-0 rounded-full"
                          style={{ backgroundColor: area.color }}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">{area.name}</p>
                          {area.description ? (
                            <p className="truncate text-xs text-muted">{area.description}</p>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEditFocusArea(area)}
                          className="grid size-7 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                          aria-label={`编辑 ${area.name}`}
                          title="编辑"
                        >
                          <Edit3 className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteFocusArea(area.id)}
                          className="grid size-7 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-[var(--apple-red)]"
                          aria-label={`删除 ${area.name}`}
                          title="删除"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </li>
                  ),
                )}
              </ul>
            ) : (
              <p className="py-4 text-center text-xs text-muted">
                <Compass className="mx-auto mb-1.5 size-5 opacity-60" />
                暂无专注领域
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingGoal)}
        onOpenChange={(open) => {
          if (!open) setDeletingGoal(null);
        }}
        onConfirm={() => void confirmDeleteGoal()}
        loading={deleteBusy}
        title={`删除目标「${deletingGoal?.title ?? ""}」？`}
        description="其下关键结果将同步删除；关联的项目和待办会保留并解除目标绑定。"
      />
    </div>
  );
}

function SummaryTile({
  label,
  value,
  unit,
  href,
}: {
  label: string;
  value: number;
  unit: string;
  href?: string;
}) {
  const card = (
    <div className="surface-card p-4 transition-colors hover:border-line-strong">
      <p className="text-xs text-muted">{label}</p>
      <p className="display mt-2 text-2xl leading-none tabular-nums">
        {value}
        <span className="ml-1 font-sans text-xs font-normal text-muted">{unit}</span>
      </p>
    </div>
  );
  return href ? <Link href={href}>{card}</Link> : card;
}
