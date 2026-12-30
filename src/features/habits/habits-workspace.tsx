"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  CalendarRange,
  Check,
  Edit3,
  Flame,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useContextMenu } from "@/components/ui/context-menu";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import type { FocusAreaItem } from "@/features/goals/types";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import {
  HABIT_COLOR_PRESETS,
  formatHabitFrequency,
  habitStreakUnit,
  type HabitFrequencyType,
  type HabitItem,
  type HabitOverviewStatsData,
} from "./types";

const HEATMAP_WEEKDAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"] as const;

type HeatCellData = HabitOverviewStatsData["heatmap"][number];

function weekdayMondayIndex(ymd: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return 0;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return (dt.getUTCDay() + 6) % 7;
}

function formatShortDateLabel(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const weekday = HEATMAP_WEEKDAYS[weekdayMondayIndex(ymd)] ?? "";
  return `${Number(m[2])}月${Number(m[3])}日 ${weekday}`;
}

function heatCellOpacity(completed: number, total: number): number {
  if (total <= 0 || completed <= 0) return 0;
  const ratio = completed / total;
  if (ratio >= 0.85) return 1;
  if (ratio >= 0.5) return 0.72;
  if (ratio >= 0.25) return 0.45;
  return 0.25;
}

export function HabitsWorkspace({
  initialHabits,
  initialStats,
  areas,
  todayYmd,
}: {
  initialHabits: HabitItem[];
  initialStats: HabitOverviewStatsData;
  areas: FocusAreaItem[];
  todayYmd: string;
}) {
  const router = useRouter();
  const { openContextMenu } = useContextMenu();
  const [habits, setHabits] = useState<HabitItem[]>(initialHabits);
  const [stats, setStats] = useState<HabitOverviewStatsData>(initialStats);
  const [areaFilter, setAreaFilter] = useState<string>("all");
  const [showArchived, setShowArchived] = useState(false);
  const [expandedHeatmapIds, setExpandedHeatmapIds] = useState<Record<string, boolean>>({});
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});

  // Create/Edit modal
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<HabitItem | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [areaId, setAreaId] = useState("");
  const [frequencyType, setFrequencyType] = useState<HabitFrequencyType>("daily");
  const [targetPerPeriod, setTargetPerPeriod] = useState("1");
  const [unit, setUnit] = useState("");
  const [color, setColor] = useState("#34C759");
  const [saving, setSaving] = useState(false);

  const [deletingHabit, setDeletingHabit] = useState<HabitItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [hoveredCell, setHoveredCell] = useState<HeatCellData | null>(null);

  const visibleHabits = useMemo(() => {
    return habits.filter((h) => {
      if (!showArchived && h.archived) return false;
      if (showArchived && !h.archived) return false;
      if (areaFilter !== "all" && h.areaId !== areaFilter) return false;
      return true;
    });
  }, [areaFilter, habits, showArchived]);

  const activeHabits = useMemo(() => habits.filter((h) => !h.archived), [habits]);
  const todayDoneCount = useMemo(
    () => activeHabits.filter((h) => h.todayDone).length,
    [activeHabits],
  );
  const totalCheckIns = useMemo(
    () => activeHabits.reduce((sum, h) => sum + h.totalCheckIns, 0),
    [activeHabits],
  );
  const bestStreak = useMemo(
    () => activeHabits.reduce((max, h) => Math.max(max, h.longestStreak), 0),
    [activeHabits],
  );
  const avgRate30d = useMemo(
    () =>
      activeHabits.length > 0
        ? Math.round(
            activeHabits.reduce((sum, h) => sum + h.completionRate30d, 0) / activeHabits.length,
          )
        : 0,
    [activeHabits],
  );

  const heatModel = useMemo(() => {
    const cells = stats.heatmap;
    if (cells.length === 0) {
      return {
        columns: [] as Array<{
          key: string;
          cells: Array<HeatCellData | null>;
          monthLabel: string;
          rangeLabel: string;
          checkIns: number;
          activeDays: number;
          fullDays: number;
          totalDays: number;
        }>,
        activeDays: 0,
        fullDays: 0,
        totalCheckIns: 0,
        maxWeekCheckIns: 1,
        todayCell: null as HeatCellData | null,
        dateRangeLabel: "",
      };
    }

    const firstWeekday = weekdayMondayIndex(cells[0]!.date);
    const padded: Array<HeatCellData | null> = [
      ...Array.from({ length: firstWeekday }, () => null),
      ...cells,
    ];
    while (padded.length % 7 !== 0) {
      padded.push(null);
    }

    const rawColumns: Array<Array<HeatCellData | null>> = [];
    for (let i = 0; i < padded.length; i += 7) {
      rawColumns.push(padded.slice(i, i + 7));
    }

    let activeDays = 0;
    let fullDays = 0;
    let totalCheckIns = 0;
    let maxWeekCheckIns = 1;
    let todayCell: HeatCellData | null = cells[cells.length - 1] ?? null;

    for (const c of cells) {
      totalCheckIns += c.count;
      if (c.completedHabits > 0 || c.count > 0) activeDays += 1;
      if (c.totalHabits > 0 && c.completedHabits >= c.totalHabits) fullDays += 1;
      if (c.date === todayYmd) todayCell = c;
    }

    const columns = rawColumns.map((colCells, colIdx) => {
      const valid = colCells.filter((c): c is HeatCellData => c !== null);
      const firstInCol = valid[0];
      const lastInCol = valid[valid.length - 1];
      const monthStart = valid.find((c) => c.date.endsWith("-01"));

      let monthLabel = "";
      if (monthStart) {
        monthLabel = `${Number(monthStart.date.slice(5, 7))}月`;
      } else if (colIdx === 0 && firstInCol) {
        const nextValid = rawColumns[1]?.filter((c): c is HeatCellData => c !== null) ?? [];
        const nextHasMonthStart = nextValid.some((c) => c.date.endsWith("-01"));
        if (!nextHasMonthStart) {
          monthLabel = `${Number(firstInCol.date.slice(5, 7))}月`;
        }
      }

      let checkIns = 0;
      let colActiveDays = 0;
      let colFullDays = 0;
      for (const c of valid) {
        checkIns += c.count;
        if (c.completedHabits > 0 || c.count > 0) colActiveDays += 1;
        if (c.totalHabits > 0 && c.completedHabits >= c.totalHabits) colFullDays += 1;
      }
      if (checkIns > maxWeekCheckIns) maxWeekCheckIns = checkIns;

      const rangeLabel =
        firstInCol && lastInCol
          ? `${firstInCol.date.slice(5).replace("-", "/")}–${lastInCol.date.slice(5).replace("-", "/")}`
          : "";

      return {
        key: firstInCol?.date ?? `col-${colIdx}`,
        cells: colCells,
        monthLabel,
        rangeLabel,
        checkIns,
        activeDays: colActiveDays,
        fullDays: colFullDays,
        totalDays: valid.length,
      };
    });

    const firstDate = cells[0]!.date.slice(5).replace("-", "/");
    const lastDate = cells[cells.length - 1]!.date.slice(5).replace("-", "/");

    return {
      columns,
      activeDays,
      fullDays,
      totalCheckIns,
      maxWeekCheckIns,
      todayCell,
      dateRangeLabel: `${firstDate} ~ ${lastDate}`,
    };
  }, [stats.heatmap, todayYmd]);

  const activeHeatCell = hoveredCell ?? heatModel.todayCell;

  async function refreshStats() {
    try {
      const nextStats = await apiFetch<HabitOverviewStatsData>("/api/habits/stats");
      setStats(nextStats);
    } catch {
      // keep optimistic UI
    }
  }

  function openNewDialog() {
    setEditingHabit(null);
    setTitle("");
    setDescription("");
    setAreaId(areaFilter !== "all" ? areaFilter : "");
    setFrequencyType("daily");
    setTargetPerPeriod("1");
    setUnit("");
    setColor("#34C759");
    setDialogOpen(true);
  }

  function openEditDialog(habit: HabitItem) {
    setEditingHabit(habit);
    setTitle(habit.title);
    setDescription(habit.description ?? "");
    setAreaId(habit.areaId ?? "");
    setFrequencyType(habit.frequencyType);
    setTargetPerPeriod(String(habit.targetPerPeriod));
    setUnit(habit.unit ?? "");
    setColor(habit.color);
    setDialogOpen(true);
  }

  async function submitHabit(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        areaId: areaId || null,
        frequencyType,
        targetPerPeriod: Math.max(1, Math.round(Number(targetPerPeriod) || 1)),
        unit: unit.trim() || null,
        color,
      };
      if (editingHabit) {
        const updated = await apiFetch<HabitItem>(`/api/habits/${editingHabit.id}`, {
          method: "PATCH",
          ...jsonBody(payload),
        });
        setHabits((prev) => prev.map((h) => (h.id === updated.id ? updated : h)));
        toast.success("习惯已更新");
      } else {
        const created = await apiFetch<HabitItem>("/api/habits", {
          method: "POST",
          ...jsonBody(payload),
        });
        setHabits((prev) => [created, ...prev]);
        toast.success("已创建新习惯");
      }
      setDialogOpen(false);
      await refreshStats();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function checkIn(
    habit: HabitItem,
    date: string,
    mode: "set" | "increment",
    undoIfDone = false,
  ) {
    if (busyIds[habit.id]) return;
    setBusyIds((prev) => ({ ...prev, [habit.id]: true }));
    try {
      const cell = habit.recentLogs.find((c) => c.date === date);
      const isAlreadyLogged = date === todayYmd ? habit.todayCount > 0 : Boolean(cell?.count);

      if (undoIfDone && isAlreadyLogged) {
        const res = await apiFetch<{ deleted: boolean; habit: HabitItem }>(
          `/api/habits/${habit.id}/check-in?date=${encodeURIComponent(date)}`,
          { method: "DELETE" },
        );
        setHabits((prev) => prev.map((h) => (h.id === habit.id ? res.habit : h)));
        toast.success(`已取消 ${date === todayYmd ? "今日" : date} 打卡`);
      } else {
        const res = await apiFetch<{ habit: HabitItem }>(
          `/api/habits/${habit.id}/check-in`,
          {
            method: "POST",
            ...jsonBody({ logDate: date, count: 1, mode }),
          },
        );
        setHabits((prev) => prev.map((h) => (h.id === habit.id ? res.habit : h)));
        toast.success(`已完成「${habit.title}」打卡`);
      }
      await refreshStats();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "打卡失败");
    } finally {
      setBusyIds((prev) => {
        const next = { ...prev };
        delete next[habit.id];
        return next;
      });
    }
  }

  async function undoDay(habit: HabitItem, date: string) {
    if (busyIds[habit.id]) return;
    setBusyIds((prev) => ({ ...prev, [habit.id]: true }));
    try {
      const res = await apiFetch<{ deleted: boolean; habit: HabitItem }>(
        `/api/habits/${habit.id}/check-in?date=${encodeURIComponent(date)}`,
        { method: "DELETE" },
      );
      setHabits((prev) => prev.map((h) => (h.id === habit.id ? res.habit : h)));
      await refreshStats();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "撤销失败");
    } finally {
      setBusyIds((prev) => {
        const next = { ...prev };
        delete next[habit.id];
        return next;
      });
    }
  }

  async function toggleArchive(habit: HabitItem) {
    try {
      const updated = await apiFetch<HabitItem>(`/api/habits/${habit.id}`, {
        method: "PATCH",
        ...jsonBody({ archived: !habit.archived }),
      });
      setHabits((prev) => prev.map((h) => (h.id === habit.id ? updated : h)));
      toast.success(updated.archived ? "已归档习惯" : "已恢复习惯");
      await refreshStats();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "操作失败");
    }
  }

  async function confirmDelete() {
    if (!deletingHabit) return;
    setDeleteBusy(true);
    try {
      await apiFetch(`/api/habits/${deletingHabit.id}`, { method: "DELETE" });
      setHabits((prev) => prev.filter((h) => h.id !== deletingHabit.id));
      setDeletingHabit(null);
      toast.success("习惯已删除");
      await refreshStats();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="fade-up space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="display text-3xl leading-[1.1] sm:text-[2.5rem]">习惯打卡</h1>
          <p className="mt-2 text-sm text-muted">
            跟踪日常微习惯、连续记录 Streak 与近 12 周稳定度。
          </p>
        </div>

        <Button size="sm" variant="accent" onClick={openNewDialog}>
          <Plus className="size-3.5" />
          新建习惯
        </Button>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KpiTile label="今日完成" value={`${todayDoneCount}/${activeHabits.length}`} unit="项" />
        <KpiTile label="累计打卡" value={String(totalCheckIns)} unit="次" />
        <KpiTile label="最佳连续" value={String(bestStreak)} unit="周期" />
        <KpiTile label="30 天均达成" value={String(avgRate30d)} unit="%" />
      </section>

      <section className="surface-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="text-base font-semibold tracking-tight">近 12 周打卡热力图</h2>
            {heatModel.dateRangeLabel ? (
              <span className="font-mono text-xs text-muted">{heatModel.dateRangeLabel}</span>
            ) : null}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-muted">
            <span>少</span>
            {[0, 0.28, 0.55, 0.78, 1].map((lvl, idx) => (
              <span
                key={idx}
                className="size-3.5 rounded-[4px] border border-line/60"
                style={{
                  backgroundColor:
                    lvl === 0
                      ? "var(--surface-2)"
                      : `color-mix(in srgb, var(--apple-green) ${Math.round(lvl * 100)}%, var(--surface-2))`,
                }}
              />
            ))}
            <span>多</span>
          </div>
        </div>

        <div className="mt-4 grid gap-6 xl:grid-cols-[auto_minmax(280px,1fr)] xl:items-stretch">
          <div className="min-w-0 overflow-x-auto">
            <div className="inline-flex flex-col gap-1.5 p-1.5">
              {/* Month labels aligned with columns */}
              <div className="flex items-center gap-2">
                <span className="w-8 shrink-0" aria-hidden />
                <div className="grid grid-flow-col gap-1.5 sm:gap-2">
                  {heatModel.columns.map((col) => (
                    <span
                      key={`month-${col.key}`}
                      className="w-5 text-left font-mono text-[11px] whitespace-nowrap text-muted sm:w-6 xl:w-7"
                    >
                      {col.monthLabel}
                    </span>
                  ))}
                </div>
              </div>

              {/* Weekday axis + heatmap grid */}
              <div className="flex items-start gap-2">
                <div className="grid w-8 shrink-0 grid-rows-7 gap-1.5 sm:gap-2">
                  {HEATMAP_WEEKDAYS.map((label) => (
                    <span
                      key={label}
                      className="flex h-5 items-center text-[11px] text-muted sm:h-6 xl:h-7"
                    >
                      {label}
                    </span>
                  ))}
                </div>

                <div className="grid grid-flow-col gap-1.5 sm:gap-2">
                  {heatModel.columns.map((col) => (
                    <div key={col.key} className="grid grid-rows-7 gap-1.5 sm:gap-2">
                      {col.cells.map((cell, rowIdx) => {
                        if (!cell) {
                          return (
                            <div
                              key={`empty-${col.key}-${rowIdx}`}
                              className="size-5 sm:size-6 xl:size-7"
                              aria-hidden
                            />
                          );
                        }
                        const op = heatCellOpacity(cell.completedHabits, cell.totalHabits);
                        const isToday = cell.date === todayYmd;
                        const isActive = activeHeatCell?.date === cell.date;
                        return (
                          <div
                            key={cell.date}
                            onMouseEnter={() => setHoveredCell(cell)}
                            onMouseLeave={() => setHoveredCell(null)}
                            title={`${cell.date}：完成 ${cell.completedHabits}/${cell.totalHabits} 项习惯 · 共 ${cell.count} 次`}
                            className={cn(
                              "size-5 cursor-default rounded-[5px] border border-line/60 transition-transform sm:size-6 xl:size-7",
                              isToday && "ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-surface",
                              isActive && !isToday && "border-line-strong scale-105",
                            )}
                            style={{
                              backgroundColor:
                                op === 0
                                  ? "var(--surface-2)"
                                  : `color-mix(in srgb, var(--apple-green) ${Math.round(op * 100)}%, var(--surface-2))`,
                            }}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right overview & weekly trend panel */}
          <div className="flex min-w-0 flex-col justify-between gap-4 border-t border-line pt-4 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-6">
            <div className="rounded-xl border border-line bg-surface-2/40 px-3.5 py-2.5">
              {activeHeatCell ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-ink">
                      {formatShortDateLabel(activeHeatCell.date)}
                    </span>
                    {activeHeatCell.date === todayYmd ? (
                      <span className="rounded-full bg-[var(--accent)]/12 px-2 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                        今日
                      </span>
                    ) : null}
                  </div>
                  <span className="font-mono tabular-nums text-muted">
                    完成 {activeHeatCell.completedHabits}/{activeHeatCell.totalHabits} 项 · 打卡{" "}
                    {activeHeatCell.count} 次
                  </span>
                </div>
              ) : (
                <span className="text-xs text-muted">悬停热力图格子查看当日打卡详情</span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-line bg-surface-2/30 px-3 py-2.5">
                <p className="text-[11px] text-muted">活跃天数</p>
                <p className="mt-1 font-mono text-lg leading-none font-semibold tabular-nums text-ink">
                  {heatModel.activeDays}
                  <span className="ml-1 font-sans text-[11px] font-normal text-muted">/84 天</span>
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-2/30 px-3 py-2.5">
                <p className="text-[11px] text-muted">全勤天数</p>
                <p className="mt-1 font-mono text-lg leading-none font-semibold tabular-nums text-ink">
                  {heatModel.fullDays}
                  <span className="ml-1 font-sans text-[11px] font-normal text-muted">天</span>
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-2/30 px-3 py-2.5">
                <p className="text-[11px] text-muted">12 周打卡</p>
                <p className="mt-1 font-mono text-lg leading-none font-semibold tabular-nums text-ink">
                  {heatModel.totalCheckIns}
                  <span className="ml-1 font-sans text-[11px] font-normal text-muted">次</span>
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-muted">
                <span>每周打卡次数趋势</span>
                <span className="font-mono">近 {heatModel.columns.length} 周</span>
              </div>
              <div className="flex h-16 items-end gap-1.5 rounded-xl border border-line bg-surface-2/30 px-3 py-2">
                {heatModel.columns.map((col) => {
                  const pct =
                    col.checkIns > 0
                      ? Math.max(16, Math.round((col.checkIns / heatModel.maxWeekCheckIns) * 100))
                      : 0;
                  return (
                    <div
                      key={`bar-${col.key}`}
                      title={`${col.rangeLabel}：打卡 ${col.checkIns} 次 · 活跃 ${col.activeDays}/${col.totalDays} 天`}
                      className="flex h-full flex-1 flex-col justify-end"
                    >
                      <div
                        className={cn(
                          "w-full rounded-[3px] transition-all",
                          col.checkIns === 0 && "h-1 bg-surface-2",
                        )}
                        style={
                          col.checkIns > 0
                            ? {
                                height: `${pct}%`,
                                backgroundColor: "var(--apple-green)",
                                opacity: 0.45 + 0.55 * (col.checkIns / heatModel.maxWeekCheckIns),
                              }
                            : undefined
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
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
                <span className="size-2 rounded-full" style={{ backgroundColor: area.color }} />
                {area.name}
              </button>
            );
          })}
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-muted">
          <Switch checked={showArchived} onCheckedChange={setShowArchived} />
          显示已归档
        </label>
      </div>

      {visibleHabits.length === 0 ? (
        <EmptyState
          icon={<Flame className="size-8" />}
          title={showArchived ? "暂无已归档习惯" : "还没有习惯项"}
          description={
            showArchived
              ? "已归档的习惯会集中展示在这里。"
              : "点击右上角「新建习惯」，建立每日微习惯、每周或每月固定频次目标。"
          }
          action={
            !showArchived ? (
              <Button size="sm" variant="accent" onClick={openNewDialog}>
                <Plus className="size-3.5" /> 新建习惯
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3.5">
          {visibleHabits.map((habit) => {
            const isBusy = Boolean(busyIds[habit.id]);
            const isMulti = habit.frequencyType !== "daily" || habit.targetPerPeriod > 1;
            const periodValue =
              habit.frequencyType === "monthly"
                ? habit.monthCount
                : habit.frequencyType === "weekly"
                  ? habit.weekCount
                  : habit.todayCount;
            const periodLabel =
              habit.frequencyType === "monthly"
                ? "本月进度"
                : habit.frequencyType === "weekly"
                  ? "本周进度"
                  : "今日进度";
            const streakUnit = habitStreakUnit(habit.frequencyType);
            const last7 = habit.recentLogs.slice(-7);
            const showMiniHeat = Boolean(expandedHeatmapIds[habit.id]);

            return (
              <article
                key={habit.id}
                onContextMenu={(e) => {
                  openContextMenu(e, {
                    title: habit.title,
                    items: [
                      ...(!habit.archived
                        ? [
                            {
                              type: "item" as const,
                              label: isMulti
                                ? "今日打卡 +1"
                                : habit.todayDone
                                  ? "撤销今日打卡"
                                  : "今日打卡",
                              icon: habit.todayDone && !isMulti ? <RotateCcw /> : <Check />,
                              disabled: isBusy,
                              onSelect: () =>
                                void checkIn(habit, todayYmd, isMulti ? "increment" : "set", !isMulti),
                            },
                            ...(isMulti && habit.todayCount > 0
                              ? [
                                  {
                                    type: "item" as const,
                                    label: "撤销今日记录",
                                    icon: <RotateCcw />,
                                    disabled: isBusy,
                                    onSelect: () => void undoDay(habit, todayYmd),
                                  },
                                ]
                              : []),
                          ]
                        : []),
                      {
                        type: "item",
                        label: showMiniHeat ? "收起打卡日历" : "展开打卡日历",
                        icon: <CalendarRange />,
                        onSelect: () =>
                          setExpandedHeatmapIds((prev) => ({
                            ...prev,
                            [habit.id]: !prev[habit.id],
                          })),
                      },
                      {
                        type: "item",
                        label: "编辑习惯",
                        icon: <Edit3 />,
                        onSelect: () => openEditDialog(habit),
                      },
                      {
                        type: "item",
                        label: habit.archived ? "恢复习惯" : "归档习惯",
                        icon: habit.archived ? <ArchiveRestore /> : <Archive />,
                        onSelect: () => void toggleArchive(habit),
                      },
                      { type: "separator" },
                      {
                        type: "item",
                        label: "删除习惯",
                        icon: <Trash2 />,
                        danger: true,
                        onSelect: () => setDeletingHabit(habit),
                      },
                    ],
                  });
                }}
                className="surface-card p-5"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: habit.color }}
                      />
                      <h3 className="text-base font-semibold tracking-tight text-ink">
                        {habit.title}
                      </h3>
                      {habit.area ? (
                        <span className="rounded-full border border-line bg-surface-2/60 px-2 py-0.5 text-[11px] text-ink-soft">
                          {habit.area.name}
                        </span>
                      ) : null}
                      <span className="rounded-full border border-line bg-surface-2/60 px-2 py-0.5 text-[11px] text-muted">
                        {formatHabitFrequency(habit)}
                      </span>
                      <span className="inline-flex items-center rounded-full border border-line bg-surface-2/60 px-2.5 py-0.5 text-[11px] text-muted">
                        {habit.frequencyType === "monthly" ? "本月达成率：" : "近30天达成率："}
                        <span className="font-mono tabular-nums text-ink-soft">
                          {habit.completionRate30d}%
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--apple-orange)]">
                        <Flame className="size-3.5" />
                        连续 {habit.currentStreak} {streakUnit}
                      </span>
                    </div>

                    {habit.description ? (
                      <p className="text-xs text-muted">{habit.description}</p>
                    ) : null}

                    {isMulti ? (
                      <div className="max-w-md space-y-1">
                        <div className="flex items-center justify-between font-mono text-[11px] text-muted">
                          <span>
                            {periodLabel}：{periodValue} / {habit.targetPerPeriod}{" "}
                            {habit.unit || "次"}
                          </span>
                          <span>最长连续 {habit.longestStreak} {streakUnit}</span>
                        </div>
                        <Progress value={periodValue} max={habit.targetPerPeriod} />
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {/* Last 7 days quick toggle */}
                    <div className="flex items-center gap-1">
                      {last7.map((cell) => {
                        const isTodayCell = cell.date === todayYmd;
                        return (
                          <button
                            key={cell.date}
                            type="button"
                            disabled={isBusy || habit.archived}
                            onClick={() =>
                              void checkIn(habit, cell.date, "set", true)
                            }
                            title={`${cell.date}（${cell.done ? "已达成，点击撤回" : "点击打卡"}）`}
                            className={cn(
                              "flex h-8 w-7 flex-col items-center justify-center rounded-lg border font-mono text-[10px] transition-colors",
                              cell.done
                                ? "border-transparent text-white"
                                : cell.count > 0
                                  ? "border-line-strong bg-surface-2 text-ink"
                                  : "border-line bg-surface-2/40 text-muted hover:border-line-strong",
                              isTodayCell && !cell.done && "border-[var(--accent)]/60",
                            )}
                            style={cell.done ? { backgroundColor: habit.color } : undefined}
                          >
                            <span>{cell.date.slice(8)}</span>
                            <span className="text-[9px] leading-none">
                              {cell.done ? "✓" : cell.count > 0 ? cell.count : "·"}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Today check-in primary button */}
                    {!habit.archived ? (
                      isMulti ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant={habit.todayDone ? "outline" : "accent"}
                            disabled={isBusy}
                            onClick={() => void checkIn(habit, todayYmd, "increment", false)}
                          >
                            <Plus className="size-3.5" />
                            打卡 +1
                          </Button>
                          {habit.todayCount > 0 ? (
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              disabled={isBusy}
                              onClick={() => void undoDay(habit, todayYmd)}
                              title="撤销今日记录"
                              aria-label="撤销今日记录"
                            >
                              <RotateCcw className="size-3.5" />
                            </Button>
                          ) : null}
                        </div>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant={habit.todayDone ? "outline" : "accent"}
                          disabled={isBusy}
                          onClick={() => void checkIn(habit, todayYmd, "set", true)}
                        >
                          <Check className="size-3.5" />
                          {habit.todayDone ? "今日已完成" : "今日打卡"}
                        </Button>
                      )
                    ) : null}

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedHeatmapIds((prev) => ({
                            ...prev,
                            [habit.id]: !prev[habit.id],
                          }))
                        }
                        title="展开 12 周热力图"
                        aria-label="展开 12 周热力图"
                        className="grid size-7 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                      >
                        <CalendarRange className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditDialog(habit)}
                        title="编辑"
                        aria-label={`编辑 ${habit.title}`}
                        className="grid size-7 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                      >
                        <Edit3 className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleArchive(habit)}
                        title={habit.archived ? "恢复" : "归档"}
                        aria-label={habit.archived ? "恢复习惯" : "归档习惯"}
                        className="grid size-7 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                      >
                        {habit.archived ? (
                          <ArchiveRestore className="size-3.5" />
                        ) : (
                          <Archive className="size-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingHabit(habit)}
                        title="删除"
                        aria-label={`删除 ${habit.title}`}
                        className="grid size-7 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-[var(--apple-red)]"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {showMiniHeat ? (
                  <div className="mt-4 border-t border-line pt-3">
                    <div className="mb-2 flex items-center justify-between text-xs text-muted">
                      <span>近 84 天打卡轨迹</span>
                      <span className="font-mono">
                        累计 {habit.totalCheckIns} {habit.unit || "次"} · 最长连续 {habit.longestStreak} {streakUnit}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {habit.recentLogs.map((cell) => (
                        <button
                          key={cell.date}
                          type="button"
                          disabled={habit.archived}
                          onClick={() => void checkIn(habit, cell.date, "set", true)}
                          title={`${cell.date}：${cell.count} ${habit.unit || "次"}`}
                          className="size-3 rounded-[2px] border border-line/50 transition-transform hover:scale-125"
                          style={{
                            backgroundColor: cell.done
                              ? habit.color
                              : cell.count > 0
                                ? `color-mix(in srgb, ${habit.color} 45%, var(--surface-2))`
                                : "var(--surface-2)",
                          }}
                        />
                      ))}
                    </div>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent title={editingHabit ? "编辑习惯" : "新建习惯"}>
          <form onSubmit={submitHabit} className="space-y-4">
            <div className="space-y-1.5">
              <Label>习惯名称</Label>
              <Input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：每日阅读 30 分钟 / 每周力量训练 3 次"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>频次周期</Label>
                <Select
                  value={frequencyType}
                  onChange={(v) => setFrequencyType(v as HabitFrequencyType)}
                  size="sm"
                  options={[
                    { value: "daily", label: "每日习惯" },
                    { value: "weekly", label: "每周习惯" },
                    { value: "monthly", label: "每月习惯" },
                  ]}
                />
              </div>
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
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>每周期目标次数</Label>
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={targetPerPeriod}
                  onChange={(e) => setTargetPerPeriod(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>单位（可选）</Label>
                <Input
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="次 / 分钟 / 杯 / 页"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>主题色</Label>
              <div className="flex items-center gap-2">
                {HABIT_COLOR_PRESETS.map((c) => (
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
              <Label>备注（可选）</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="触发提示、执行标准或最小起步动作…"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                取消
              </Button>
              <Button
                type="submit"
                size="sm"
                variant="accent"
                loading={saving}
                disabled={!title.trim()}
              >
                保存习惯
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingHabit)}
        onOpenChange={(open) => {
          if (!open) setDeletingHabit(null);
        }}
        onConfirm={() => void confirmDelete()}
        loading={deleteBusy}
        title={`删除习惯「${deletingHabit?.title ?? ""}」？`}
        description="该习惯及其全部历史打卡日志将被永久删除；如想保留历史记录建议使用「归档」。"
      />
    </div>
  );
}

function KpiTile({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="surface-card p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="display mt-2 text-2xl leading-none tabular-nums">
        {value}
        <span className="ml-1 font-sans text-xs font-normal text-muted">{unit}</span>
      </p>
    </div>
  );
}
