"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Repeat } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ComponentProps } from "react";
import {
  DEFAULT_TASK_CALENDAR_PREFS,
  deriveCalendarMetrics,
  type CalendarColorBy,
  type TaskCalendarPrefs,
} from "@/lib/task-calendar-prefs";
import { DEFAULT_TASK_CATEGORIES, resolveTagStyle, type TaskCategoryOption } from "@/lib/task-categories";
import { cn, todayISO, toDateOnly } from "@/lib/utils";
import { CalendarPrefsPopover } from "./calendar-prefs-popover";
import {
  PRIORITY_META,
  addDaysYmd,
  addMonthsYmd,
  diffDaysYmd,
  formatTimeRange,
  getTaskDateSpan,
  monthGridDays,
  packWeekTaskLanes,
  startOfWeek,
  type CalendarZoom,
  type PlacedWeekTask,
  type TaskItem,
} from "./types";

const WEEKDAYS_MONDAY = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const WEEKDAYS_SUNDAY = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 06:00 - 23:00
const MONTH_HEADER_OFFSET = 44;

function resolveCalendarBarClass(
  task: TaskItem,
  categories: TaskCategoryOption[],
  colorBy: CalendarColorBy,
): string {
  if (task.status === "done") {
    return "border-line bg-surface-2/85 text-muted line-through";
  }

  if (colorBy === "category" && task.tags.length > 0) {
    return resolveTagStyle(task.tags[0]!, categories).pillClass;
  }

  return PRIORITY_META[task.priority].pillClass;
}

function isWeekendYmd(ymd: string): boolean {
  const day = new Date(`${ymd}T12:00:00`).getDay();
  return day === 0 || day === 6;
}

interface ResizeState {
  taskId: string;
  edge: "start" | "end";
  origStart: string;
  origEnd: string;
  currentStart: string;
  currentEnd: string;
}

function getTaskHour(task: TaskItem): number | null {
  if (task.isAllDay || !task.startAt) return null;
  const d = new Date(task.startAt);
  if (Number.isNaN(d.getTime())) return null;
  return Math.min(23, Math.max(6, d.getHours()));
}

export function CalendarView({
  tasks,
  categories = DEFAULT_TASK_CATEGORIES,
  prefs = DEFAULT_TASK_CALENDAR_PREFS,
  prefsSaveState = "idle",
  onChangePrefs,
  onResetPrefs,
  onSelectTask,
  onToggleDone,
  onContextMenuTask,
  onContextMenuDay,
  onQuickCreateForDate,
  onReschedule,
  onUpdateDateRange,
}: {
  tasks: TaskItem[];
  categories?: TaskCategoryOption[];
  prefs?: TaskCalendarPrefs;
  prefsSaveState?: "idle" | "saving" | "saved";
  onChangePrefs?: (patch: Partial<TaskCalendarPrefs>) => void;
  onResetPrefs?: () => void;
  onSelectTask: (task: TaskItem) => void;
  onToggleDone: (task: TaskItem) => void;
  onContextMenuTask?: (event: React.MouseEvent, task: TaskItem) => void;
  onContextMenuDay?: (event: React.MouseEvent, ymd: string, switchToDay: () => void) => void;
  onQuickCreateForDate: (dueDate: string, hour?: number) => void;
  onReschedule: (
    taskId: string,
    targetDate: string,
    targetHour?: number,
    originDate?: string,
  ) => void;
  onUpdateDateRange: (taskId: string, startDate: string, dueDate: string) => void;
}) {
  const metrics = useMemo(
    () => deriveCalendarMetrics(prefs.cellMinHeight, prefs.barFontSize),
    [prefs.barFontSize, prefs.cellMinHeight],
  );
  const weekdays = prefs.weekStart === "sunday" ? WEEKDAYS_SUNDAY : WEEKDAYS_MONDAY;
  const today = todayISO();
  const [zoom, setZoom] = useState<CalendarZoom>("month");
  const [anchorYmd, setAnchorYmd] = useState(today);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [resizeState, setResizeState] = useState<ResizeState | null>(null);
  const [expandedWeeks, setExpandedWeeks] = useState<Record<string, boolean>>({});

  const resizeRef = useRef<ResizeState | null>(null);
  const suppressClickRef = useRef(false);
  const cachedCellRectsRef = useRef<Array<{ ymd: string; left: number; right: number; top: number; bottom: number }>>([]);
  const moveRafRef = useRef<number | null>(null);
  const pendingPointRef = useRef<{ x: number; y: number } | null>(null);
  const onUpdateDateRangeRef = useRef(onUpdateDateRange);
  onUpdateDateRangeRef.current = onUpdateDateRange;

  useEffect(() => {
    if (!resizeState) return;
    resizeRef.current = resizeState;
    document.body.style.cursor = "ew-resize";
    document.body.style.userSelect = "none";

    // Cache all day cell bounding rects once at drag start so pointermove avoids layout queries.
    const cells = document.querySelectorAll<HTMLElement>("[data-calendar-date]");
    const rects: Array<{ ymd: string; left: number; right: number; top: number; bottom: number }> = [];
    cells.forEach((el) => {
      const ymd = el.dataset.calendarDate;
      if (!ymd) return;
      const r = el.getBoundingClientRect();
      rects.push({ ymd, left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    });
    cachedCellRectsRef.current = rects;

    function hitTestDate(clientX: number, clientY: number): string | null {
      for (const rect of cachedCellRectsRef.current) {
        if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
          return rect.ymd;
        }
      }
      return null;
    }

    function applyHoverPoint(clientX: number, clientY: number) {
      const current = resizeRef.current;
      if (!current) return;
      const hoveredYmd = hitTestDate(clientX, clientY);
      if (!hoveredYmd) return;

      const nextStart =
        current.edge === "start"
          ? hoveredYmd <= current.origEnd
            ? hoveredYmd
            : current.origEnd
          : current.origStart;
      const nextEnd =
        current.edge === "end"
          ? hoveredYmd >= current.origStart
            ? hoveredYmd
            : current.origStart
          : current.origEnd;

      if (nextStart === current.currentStart && nextEnd === current.currentEnd) return;
      const updated: ResizeState = { ...current, currentStart: nextStart, currentEnd: nextEnd };
      resizeRef.current = updated;
      setResizeState(updated);
    }

    function handlePointerMove(event: PointerEvent) {
      pendingPointRef.current = { x: event.clientX, y: event.clientY };
      if (moveRafRef.current !== null) return;
      moveRafRef.current = requestAnimationFrame(() => {
        moveRafRef.current = null;
        const pt = pendingPointRef.current;
        if (pt) applyHoverPoint(pt.x, pt.y);
      });
    }

    function finishResize() {
      if (moveRafRef.current !== null) {
        cancelAnimationFrame(moveRafRef.current);
        moveRafRef.current = null;
      }
      pendingPointRef.current = null;
      cachedCellRectsRef.current = [];
      const finalState = resizeRef.current;
      resizeRef.current = null;
      setResizeState(null);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";

      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 150);

      if (
        finalState &&
        (finalState.currentStart !== finalState.origStart ||
          finalState.currentEnd !== finalState.origEnd)
      ) {
        onUpdateDateRangeRef.current(
          finalState.taskId,
          finalState.currentStart,
          finalState.currentEnd,
        );
      }
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", finishResize);
    window.addEventListener("pointercancel", finishResize);
    return () => {
      if (moveRafRef.current !== null) {
        cancelAnimationFrame(moveRafRef.current);
        moveRafRef.current = null;
      }
      cachedCellRectsRef.current = [];
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", finishResize);
      window.removeEventListener("pointercancel", finishResize);
    };
  }, [Boolean(resizeState)]);

  const effectiveTasks = useMemo(() => {
    if (!resizeState) return tasks;
    return tasks.map((task) =>
      task.id === resizeState.taskId
        ? { ...task, startDate: resizeState.currentStart, dueDate: resizeState.currentEnd }
        : task,
    );
  }, [resizeState, tasks]);

  const [anchorYear, anchorMonth] = useMemo(() => {
    const [y, m] = anchorYmd.split("-").map(Number);
    return [y || new Date().getFullYear(), (m || 1) - 1];
  }, [anchorYmd]);

  const monthCells = useMemo(
    () => monthGridDays(anchorYear, anchorMonth, prefs.weekStart),
    [anchorYear, anchorMonth, prefs.weekStart],
  );

  const monthWeeks = useMemo(
    () => Array.from({ length: 6 }, (_, i) => monthCells.slice(i * 7, (i + 1) * 7)),
    [monthCells],
  );

  const visibleDays = useMemo(() => {
    if (zoom === "day") return [anchorYmd];
    const start = startOfWeek(anchorYmd, prefs.weekStart);
    return Array.from({ length: 7 }, (_, i) => addDaysYmd(start, i));
  }, [anchorYmd, prefs.weekStart, zoom]);

  const headerTitle = useMemo(() => {
    if (zoom === "month") return `${anchorYear} 年 ${anchorMonth + 1} 月`;
    if (zoom === "day") {
      const d = new Date(`${anchorYmd}T12:00:00`);
      return d.toLocaleDateString("zh-CN", {
        year: "numeric",
        month: "long",
        day: "numeric",
        weekday: "short",
      });
    }
    const start = visibleDays[0]!;
    const end = visibleDays[6]!;
    return `${start.slice(5)} ~ ${end.slice(5)}`;
  }, [anchorMonth, anchorYear, anchorYmd, visibleDays, zoom]);

  function shift(dir: -1 | 1) {
    if (zoom === "month") setAnchorYmd((prev) => addMonthsYmd(prev, dir));
    else if (zoom === "week") setAnchorYmd((prev) => addDaysYmd(prev, dir * 7));
    else setAnchorYmd((prev) => addDaysYmd(prev, dir));
  }

  const startEdgeResize = useCallback(
    (event: React.PointerEvent, task: TaskItem, edge: "start" | "end") => {
      event.stopPropagation();
      event.preventDefault();
      const span = getTaskDateSpan(task);
      if (!span) return;
      const initial: ResizeState = {
        taskId: task.id,
        edge,
        origStart: span.start,
        origEnd: span.end,
        currentStart: span.start,
        currentEnd: span.end,
      };
      resizeRef.current = initial;
      setResizeState(initial);
    },
    [],
  );

  const startTaskDrag = useCallback(
    (
      event: React.DragEvent<HTMLElement>,
      task: TaskItem,
      barStartYmd: string,
      barColSpan: number,
    ) => {
      if (resizeRef.current) {
        event.preventDefault();
        return;
      }
      event.stopPropagation();
      const rect = event.currentTarget.getBoundingClientRect();
      const relX =
        rect.width > 0 ? Math.max(0, Math.min(0.999, (event.clientX - rect.left) / rect.width)) : 0;
      const dayOffset = Math.floor(relX * barColSpan);
      const originDate = addDaysYmd(barStartYmd, dayOffset);
      event.dataTransfer.setData("text/task-id", task.id);
      event.dataTransfer.setData("text/task-origin-date", originDate);
      event.dataTransfer.effectAllowed = "move";
    },
    [],
  );

  const handleDrop = useCallback(
    (event: React.DragEvent, targetDate: string, targetHour?: number) => {
      event.preventDefault();
      setDragOverKey(null);
      const taskId = event.dataTransfer.getData("text/task-id");
      const originDate = event.dataTransfer.getData("text/task-origin-date") || undefined;
      if (taskId) onReschedule(taskId, targetDate, targetHour, originDate);
    },
    [onReschedule],
  );

  const handleSafeSelect = useCallback(
    (task: TaskItem) => {
      if (suppressClickRef.current || resizeRef.current) return;
      onSelectTask(task);
    },
    [onSelectTask],
  );

  const weekModels = useMemo(() => {
    return monthWeeks.map((weekCells, weekIdx) => {
      const weekDays = weekCells.map((c) => c.ymd);
      const weekKey = weekDays[0] ?? String(weekIdx);
      const placed = packWeekTaskLanes(effectiveTasks, weekDays);
      const totalLaneCount = placed.reduce((max, item) => Math.max(max, item.lane + 1), 0);
      const hasOverflow = totalLaneCount > metrics.maxMonthLanes;
      const overflowByCol = Array.from({ length: 7 }, (_, col) =>
        placed.filter(
          (item) =>
            item.lane >= metrics.maxMonthLanes &&
            col >= item.colStart &&
            col < item.colStart + item.colSpan,
        ).length,
      );
      return {
        weekCells,
        weekDays,
        weekKey,
        placed,
        totalLaneCount,
        hasOverflow,
        overflowByCol,
      };
    });
  }, [effectiveTasks, metrics.maxMonthLanes, monthWeeks]);

  const hourlyTasksByCell = useMemo(() => {
    if (zoom === "month") return new Map<string, TaskItem[]>();
    const map = new Map<string, TaskItem[]>();
    const daySet = new Set(visibleDays);
    for (const t of effectiveTasks) {
      if (t.status === "cancelled") continue;
      const hour = getTaskHour(t);
      if (hour === null) continue;
      const span = getTaskDateSpan(t);
      if (span && span.start !== span.end) continue;
      const taskDay = span?.start || (t.startAt ? toDateOnly(t.startAt) : "");
      if (!taskDay || !daySet.has(taskDay)) continue;
      const cellKey = `${taskDay}-${hour}`;
      const list = map.get(cellKey) ?? [];
      list.push(t);
      map.set(cellKey, list);
    }
    return map;
  }, [effectiveTasks, visibleDays, zoom]);

  const topAllDayTasks = useMemo(
    () =>
      effectiveTasks.filter((task) => {
        if (task.status === "cancelled") return false;
        const span = getTaskDateSpan(task);
        if (!span) return false;
        return task.isAllDay || !task.startAt || span.start !== span.end;
      }),
    [effectiveTasks],
  );

  const placedTopBarTasks = useMemo(
    () => packWeekTaskLanes(topAllDayTasks, visibleDays),
    [topAllDayTasks, visibleDays],
  );

  const maxTopLanes = useMemo(
    () => placedTopBarTasks.reduce((max, item) => Math.max(max, item.lane + 1), 0),
    [placedTopBarTasks],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="icon-sm" variant="outline" onClick={() => shift(-1)} aria-label="上一周期">
            <ChevronLeft className="size-4" />
          </Button>
          <Button size="sm" variant="outline" onClick={() => setAnchorYmd(today)}>
            今天
          </Button>
          <Button size="icon-sm" variant="outline" onClick={() => shift(1)} aria-label="下一周期">
            <ChevronRight className="size-4" />
          </Button>
          <h2 className="ml-2 text-xl font-semibold tracking-tight">{headerTitle}</h2>

          {resizeState ? (
            <span className="ml-2 inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/40 bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] px-2.5 py-0.5 font-mono text-xs text-[var(--accent)]">
              调整范围：{resizeState.currentStart.slice(5)} → {resizeState.currentEnd.slice(5)}（
              {diffDaysYmd(resizeState.currentStart, resizeState.currentEnd) + 1} 天）
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="hidden text-xs text-muted xl:inline">
            提示：拖动任务条左右边缘可调整开始与截止日期
          </span>
          <div data-surface="well" className="inline-flex rounded-[var(--primitive-radius-control)] p-1">
            {(
              [
                ["month", "月"],
                ["week", "周"],
                ["day", "日"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setZoom(key)}
                data-surface={zoom === key ? "control" : undefined}
                className={cn(
                  "rounded-[var(--primitive-radius-item)] px-3.5 py-1.5 text-[13px] font-medium transition-colors",
                  zoom === key ? "text-ink" : "text-muted hover:text-ink",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {onChangePrefs && onResetPrefs ? (
            <CalendarPrefsPopover
              prefs={prefs}
              saveState={prefsSaveState}
              onChange={onChangePrefs}
              onReset={onResetPrefs}
            />
          ) : null}
        </div>
      </div>

      <div
        className="mx-auto w-full transition-[max-width] duration-200"
        style={{ maxWidth: prefs.widthPercent < 100 ? `${prefs.widthPercent}%` : undefined }}
      >
      {zoom === "month" ? (
        <div
          className={cn(
            "overflow-hidden",
            prefs.stylePreset === "notion"
              ? "rounded-xl border border-line bg-surface"
              : "surface-card",
          )}
        >
          <div
            className={cn(
              "grid grid-cols-7",
              prefs.stylePreset === "notion"
                ? "border-b border-line/70 bg-transparent"
                : "border-b border-line bg-surface-2/60",
            )}
          >
            {weekdays.map((day, idx) => {
              const isWeekend =
                prefs.weekStart === "sunday" ? idx === 0 || idx === 6 : idx === 5 || idx === 6;
              return (
                <div
                  key={day}
                  className={cn(
                    "px-3 py-3 text-center text-[13px] font-medium text-muted",
                    prefs.stylePreset === "weekend_tint" &&
                      isWeekend &&
                      "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
                  )}
                >
                  {day}
                </div>
              );
            })}
          </div>

          <div
            className={cn(
              "divide-y",
              prefs.stylePreset === "notion" ? "divide-line/60" : "divide-line",
            )}
          >
            {weekModels.map(({ weekCells, weekDays, weekKey, placed, totalLaneCount, hasOverflow, overflowByCol }) => {
              const isExpanded = prefs.defaultExpandAll || Boolean(expandedWeeks[weekKey]);
              const showExpandBtn = !prefs.defaultExpandAll && hasOverflow;
              const visibleBars = isExpanded
                ? placed
                : placed.filter((item) => item.lane < metrics.maxMonthLanes);
              const visibleLaneCount = isExpanded
                ? totalLaneCount
                : Math.min(totalLaneCount, metrics.maxMonthLanes);

              const rowHeight = Math.max(
                prefs.cellMinHeight,
                MONTH_HEADER_OFFSET -
                  metrics.barRowGap +
                  visibleLaneCount * metrics.lanePitch +
                  (showExpandBtn ? 38 : 16),
              );

              return (
                <div
                  key={weekKey}
                  className="relative transition-[min-height] duration-200"
                  style={{ minHeight: `${rowHeight}px` }}
                >
                  {/* Day background cells */}
                  <div
                    className={cn(
                      "grid h-full grid-cols-7 divide-x transition-[min-height] duration-200",
                      prefs.stylePreset === "notion" ? "divide-line/60" : "divide-line",
                    )}
                    style={{ minHeight: `${rowHeight}px` }}
                  >
                    {weekCells.map((cell, colIdx) => {
                      const isToday = cell.ymd === today;
                      const isOver = dragOverKey === cell.ymd;
                      const overflow = overflowByCol[colIdx] ?? 0;
                      const isWeekendCol =
                        prefs.weekStart === "sunday"
                          ? colIdx === 0 || colIdx === 6
                          : colIdx === 5 || colIdx === 6;

                      return (
                        <div
                          key={cell.ymd}
                          data-calendar-date={cell.ymd}
                          onContextMenu={(e) =>
                            onContextMenuDay?.(e, cell.ymd, () => {
                              setAnchorYmd(cell.ymd);
                              setZoom("day");
                            })
                          }
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (dragOverKey !== cell.ymd) setDragOverKey(cell.ymd);
                          }}
                          onDragLeave={() => {
                            if (dragOverKey === cell.ymd) setDragOverKey(null);
                          }}
                          onDrop={(e) => handleDrop(e, cell.ymd)}
                          className={cn(
                            "group relative flex flex-col justify-between p-2 transition-colors sm:p-2.5",
                            prefs.stylePreset === "weekend_tint" && isWeekendCol
                              ? cell.inMonth
                                ? "bg-emerald-500/[0.11] dark:bg-emerald-400/[0.11]"
                                : "bg-emerald-500/[0.05] text-muted/60 dark:bg-emerald-400/[0.05]"
                              : !cell.inMonth &&
                                  (prefs.stylePreset === "notion"
                                    ? "text-muted/45"
                                    : "bg-surface-2/35 text-muted/60"),
                            prefs.stylePreset === "weekend_tint" &&
                              isToday &&
                              !isWeekendCol &&
                              "bg-[color-mix(in_srgb,var(--accent)_6%,transparent)]",
                            isOver && "bg-[color-mix(in_srgb,var(--accent)_10%,transparent)]",
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className={cn(
                                "inline-flex size-7 items-center justify-center rounded-full font-mono text-sm font-medium tabular-nums",
                                isToday
                                  ? "bg-[var(--accent)] font-semibold text-white"
                                  : "text-ink-soft",
                              )}
                            >
                              {cell.day}
                            </span>
                            <button
                              type="button"
                              onClick={() => onQuickCreateForDate(cell.ymd)}
                              className="grid size-6 place-items-center rounded-md text-muted opacity-0 transition-opacity hover:bg-surface-2 hover:text-ink group-hover:opacity-100"
                              aria-label={`在 ${cell.ymd} 新建待办`}
                            >
                              <Plus className="size-4" />
                            </button>
                          </div>

                          {!prefs.defaultExpandAll && overflow > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedWeeks((prev) => ({
                                  ...prev,
                                  [weekKey]: !isExpanded,
                                }))
                              }
                              className="relative z-20 mt-auto self-start rounded-md px-1.5 py-0.5 font-mono text-xs font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                            >
                              {isExpanded ? "收起" : `+${overflow} 项`}
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  {/* Multi-day & single-day task bar lanes */}
                  {visibleBars.length > 0 ? (
                    <div
                      className="pointer-events-none absolute inset-x-0 top-[44px] z-10 grid grid-cols-7 px-1"
                      style={{
                        gridAutoRows: `${metrics.barHeight}px`,
                        rowGap: `${metrics.barRowGap}px`,
                      }}
                    >
                      {visibleBars.map((item) => (
                        <CalendarTaskBar
                          key={`${item.task.id}-${weekKey}`}
                          item={item}
                          weekDays={weekDays}
                          categories={categories}
                          barHeight={metrics.barHeight}
                          barFontSize={prefs.barFontSize}
                          showTaskTags={prefs.showTaskTags}
                          colorBy={prefs.colorBy}
                          isResizingThis={resizeState?.taskId === item.task.id}
                          disableNativeDrag={Boolean(resizeState)}
                          onSelect={handleSafeSelect}
                          onToggleDone={onToggleDone}
                          onContextMenu={onContextMenuTask}
                          onStartResize={startEdgeResize}
                          onDragStart={startTaskDrag}
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div
          className={cn(
            "overflow-x-auto",
            prefs.stylePreset === "notion"
              ? "rounded-xl border border-line bg-surface"
              : "surface-card",
          )}
        >
          <div className={cn("min-w-[680px]", zoom === "day" && "min-w-0")}>
            {/* Day headers */}
            <div
              className={cn(
                "grid border-b",
                prefs.stylePreset === "notion"
                  ? "border-line/70 bg-transparent"
                  : "border-line bg-surface-2/60",
              )}
              style={{ gridTemplateColumns: `76px repeat(${visibleDays.length}, minmax(0, 1fr))` }}
            >
              <div className="px-2 py-3 text-center font-mono text-xs text-muted">日期</div>
              {visibleDays.map((ymd) => {
                const d = new Date(`${ymd}T12:00:00`);
                const isToday = ymd === today;
                const isWeekendCol = isWeekendYmd(ymd);
                return (
                  <div
                    key={ymd}
                    data-calendar-date={ymd}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverKey(`allday-${ymd}`);
                    }}
                    onDragLeave={() => setDragOverKey(null)}
                    onDrop={(e) => handleDrop(e, ymd)}
                    className={cn(
                      "flex items-center justify-between border-l border-line px-3 py-3",
                      prefs.stylePreset === "weekend_tint" &&
                        isWeekendCol &&
                        "bg-emerald-500/12 dark:bg-emerald-500/15",
                      dragOverKey === `allday-${ymd}` &&
                        "bg-[color-mix(in_srgb,var(--accent)_10%,transparent)]",
                    )}
                  >
                    <span
                      className={cn(
                        "text-sm font-medium",
                        isToday
                          ? "text-[var(--accent)]"
                          : prefs.stylePreset === "weekend_tint" && isWeekendCol
                            ? "text-emerald-700 dark:text-emerald-300"
                            : "text-ink-soft",
                      )}
                    >
                      {d.toLocaleDateString("zh-CN", {
                        month: "numeric",
                        day: "numeric",
                        weekday: "short",
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => onQuickCreateForDate(ymd)}
                      className="grid size-6 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-ink"
                      aria-label={`新建 ${ymd} 全天待办`}
                    >
                      <Plus className="size-4" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* All-day / Multi-day bar lane section */}
            <div
              className="relative grid border-b border-line bg-surface/30"
              style={{
                gridTemplateColumns: `76px repeat(${visibleDays.length}, minmax(0, 1fr))`,
                minHeight: `${Math.max(56, 16 + maxTopLanes * metrics.lanePitch)}px`,
              }}
            >
              <div className="flex items-start justify-center px-2 py-3 font-mono text-xs text-muted">
                全天/跨天
              </div>
              {visibleDays.map((ymd) => {
                const isWeekendCol = isWeekendYmd(ymd);
                return (
                  <div
                    key={`bg-${ymd}`}
                    data-calendar-date={ymd}
                    onContextMenu={(e) =>
                      onContextMenuDay?.(e, ymd, () => {
                        setAnchorYmd(ymd);
                        setZoom("day");
                      })
                    }
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverKey !== `allday-${ymd}`) setDragOverKey(`allday-${ymd}`);
                    }}
                    onDragLeave={() => {
                      if (dragOverKey === `allday-${ymd}`) setDragOverKey(null);
                    }}
                    onDrop={(e) => handleDrop(e, ymd)}
                    className={cn(
                      "border-l border-line transition-colors",
                      prefs.stylePreset === "weekend_tint" &&
                        isWeekendCol &&
                        "bg-emerald-500/[0.11] dark:bg-emerald-400/[0.11]",
                      dragOverKey === `allday-${ymd}` &&
                        "bg-[color-mix(in_srgb,var(--accent)_10%,transparent)]",
                    )}
                  />
                );
              })}

              {placedTopBarTasks.length > 0 ? (
                <div
                  className="pointer-events-none absolute inset-y-2 right-0 left-[76px] z-10 grid px-1"
                  style={{
                    gridTemplateColumns: `repeat(${visibleDays.length}, minmax(0, 1fr))`,
                    gridAutoRows: `${metrics.barHeight}px`,
                    rowGap: `${metrics.barRowGap}px`,
                  }}
                >
                  {placedTopBarTasks.map((item) => (
                    <CalendarTaskBar
                      key={`top-${item.task.id}`}
                      item={item}
                      weekDays={visibleDays}
                      categories={categories}
                      barHeight={metrics.barHeight}
                      barFontSize={prefs.barFontSize}
                      showTaskTags={prefs.showTaskTags}
                      colorBy={prefs.colorBy}
                      isResizingThis={resizeState?.taskId === item.task.id}
                      disableNativeDrag={Boolean(resizeState)}
                      onSelect={handleSafeSelect}
                      onToggleDone={onToggleDone}
                      onContextMenu={onContextMenuTask}
                      onStartResize={startEdgeResize}
                      onDragStart={startTaskDrag}
                    />
                  ))}
                </div>
              ) : null}
            </div>

            {/* Hourly timeline */}
            <div className="divide-y divide-line">
              {HOURS.map((hour) => (
                <div
                  key={hour}
                  className="grid"
                  style={{
                    gridTemplateColumns: `76px repeat(${visibleDays.length}, minmax(0, 1fr))`,
                    minHeight: `${metrics.hourRowHeight}px`,
                  }}
                >
                  <div className="px-2 py-2 text-right font-mono text-xs text-muted">
                    {String(hour).padStart(2, "0")}:00
                  </div>
                  {visibleDays.map((ymd) => {
                    const cellKey = `${ymd}-${hour}`;
                    const timedTasks = hourlyTasksByCell.get(cellKey) ?? [];
                    const isWeekendCol = isWeekendYmd(ymd);
                    return (
                      <div
                        key={cellKey}
                        data-calendar-date={ymd}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (dragOverKey !== cellKey) setDragOverKey(cellKey);
                        }}
                        onDragLeave={() => {
                          if (dragOverKey === cellKey) setDragOverKey(null);
                        }}
                        onDrop={(e) => handleDrop(e, ymd, hour)}
                        onClick={() => onQuickCreateForDate(ymd, hour)}
                        className={cn(
                          "cursor-pointer space-y-1.5 border-l border-line p-1.5 transition-colors",
                          prefs.stylePreset === "weekend_tint" && isWeekendCol
                            ? "bg-emerald-500/[0.09] hover:bg-emerald-500/[0.15] dark:bg-emerald-400/[0.09] dark:hover:bg-emerald-400/[0.15]"
                            : "hover:bg-surface-2/40",
                          dragOverKey === cellKey &&
                            "bg-[color-mix(in_srgb,var(--accent)_12%,transparent)]",
                        )}
                      >
                        {timedTasks.map((task) => {
                          const timeStr = formatTimeRange(task);
                          return (
                            <div
                              key={task.id}
                              draggable={!resizeState}
                              onDragStart={(e) => {
                                e.stopPropagation();
                                e.dataTransfer.setData("text/task-id", task.id);
                                e.dataTransfer.setData("text/task-origin-date", ymd);
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSafeSelect(task);
                              }}
                              onContextMenu={(e) => onContextMenuTask?.(e, task)}
                              style={{ fontSize: `${prefs.barFontSize}px` }}
                              className={cn(
                                "rounded-lg border px-2.5 py-1.5 shadow-sm",
                                resolveCalendarBarClass(task, categories, prefs.colorBy),
                              )}
                            >
                              <p className="truncate font-medium">{task.title}</p>
                              {timeStr || (prefs.showTaskTags && task.tags.length > 0) ? (
                                <div className="mt-0.5 flex flex-wrap items-center gap-1">
                                  {timeStr ? (
                                    <span
                                      className="font-mono opacity-80"
                                      style={{ fontSize: `${Math.max(10, prefs.barFontSize - 2)}px` }}
                                    >
                                      {timeStr}
                                    </span>
                                  ) : null}
                                  {prefs.showTaskTags
                                    ? task.tags.slice(0, 2).map((tag) => {
                                        const tagStyle = resolveTagStyle(tag, categories);
                                        return (
                                          <span
                                            key={tag}
                                            style={{
                                              fontSize: `${Math.min(13, Math.max(9, prefs.barFontSize - 3))}px`,
                                            }}
                                            className={cn(
                                              "inline-flex items-center rounded border px-1.5 py-[1px] font-medium leading-none",
                                              tagStyle.pillClass,
                                            )}
                                          >
                                            {tag}
                                          </span>
                                        );
                                      })
                                    : null}
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}

const CalendarTaskBar = memo(function CalendarTaskBar({
  item,
  weekDays,
  categories,
  barHeight,
  barFontSize,
  showTaskTags,
  colorBy,
  isResizingThis,
  disableNativeDrag,
  onSelect,
  onToggleDone,
  onContextMenu,
  onStartResize,
  onDragStart,
}: {
  item: PlacedWeekTask;
  weekDays: string[];
  categories: TaskCategoryOption[];
  barHeight: number;
  barFontSize: number;
  showTaskTags: boolean;
  colorBy: CalendarColorBy;
  isResizingThis: boolean;
  disableNativeDrag: boolean;
  onSelect: (task: TaskItem) => void;
  onToggleDone: (task: TaskItem) => void;
  onContextMenu?: (event: React.MouseEvent, task: TaskItem) => void;
  onStartResize: (event: React.PointerEvent, task: TaskItem, edge: "start" | "end") => void;
  onDragStart: (
    event: React.DragEvent<HTMLElement>,
    task: TaskItem,
    barStartYmd: string,
    barColSpan: number,
  ) => void;
}) {
  const { task, lane, colStart, colSpan, startsInWeek, endsInWeek } = item;
  const done = task.status === "done";
  const timeStr = formatTimeRange(task);
  const barStartYmd = weekDays[colStart] ?? weekDays[0] ?? "";
  const timeFontSize = Math.max(10, barFontSize - 2);
  const tagFontSize = Math.min(13, Math.max(9, barFontSize - 3));

  return (
    <div
      draggable={!disableNativeDrag}
      onDragStart={(e) => onDragStart(e, task, barStartYmd, colSpan)}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(task);
      }}
      onContextMenu={(e) => onContextMenu?.(e, task)}
      title={`${task.title}${item.spanStart !== item.spanEnd ? `（${item.spanStart} → ${item.spanEnd}）` : ""}`}
      style={{
        gridColumn: `${colStart + 1} / span ${colSpan}`,
        gridRow: lane + 1,
        height: `${barHeight}px`,
        fontSize: `${barFontSize}px`,
      }}
      className={cn(
        "group/bar pointer-events-auto relative mx-0.5 flex cursor-pointer items-center gap-2 border px-2.5 transition-colors hover:border-line-strong",
        startsInWeek ? "rounded-l-lg" : "ml-0 rounded-l-none border-l-0",
        endsInWeek ? "rounded-r-lg" : "mr-0 rounded-r-none border-r-0",
        resolveCalendarBarClass(task, categories, colorBy),
        isResizingThis && "ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-transparent",
      )}
    >
      {/* Left resize handle */}
      {startsInWeek ? (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={`拖动修改 ${task.title} 开始日期`}
          onPointerDown={(e) => onStartResize(e, task, "start")}
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-y-0 left-0 z-20 flex w-3 cursor-ew-resize items-center justify-center rounded-l-lg"
        >
          <span className="h-4 w-[3px] rounded-full bg-current opacity-0 transition-opacity group-hover/bar:opacity-75" />
        </div>
      ) : null}

      {startsInWeek ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleDone(task);
          }}
          className={cn(
            "relative z-10 shrink-0 rounded-full border",
            barFontSize >= 16 ? "size-4" : "size-3.5",
            done ? "border-[var(--apple-green)] bg-[var(--apple-green)]" : "border-current",
          )}
          aria-label="切换完成"
        />
      ) : null}

      <span className="min-w-0 flex-1 truncate font-medium">
        {timeStr && startsInWeek ? (
          <span className="mr-1.5 font-mono opacity-80" style={{ fontSize: `${timeFontSize}px` }}>
            {timeStr.split("–")[0]}
          </span>
        ) : null}
        {startsInWeek ? task.title : `↳ ${task.title}`}
      </span>

      {showTaskTags && endsInWeek && task.tags.length > 0 ? (
        <span className="hidden shrink-0 items-center gap-1 sm:inline-flex">
          <span
            style={{ fontSize: `${tagFontSize}px` }}
            className={cn(
              "inline-flex max-w-[64px] items-center truncate rounded border px-1.5 py-[2px] font-medium leading-none",
              resolveTagStyle(task.tags[0]!, categories).pillClass,
            )}
          >
            {task.tags[0]}
          </span>
          {task.tags.length > 1 ? (
            <span className="font-mono opacity-70" style={{ fontSize: `${tagFontSize}px` }}>
              +{task.tags.length - 1}
            </span>
          ) : null}
        </span>
      ) : null}

      {task.recurrenceRule && endsInWeek ? (
        <Repeat className="size-3 shrink-0 opacity-70" />
      ) : null}

      {/* Right resize handle */}
      {endsInWeek ? (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={`拖动修改 ${task.title} 截止日期`}
          onPointerDown={(e) => onStartResize(e, task, "end")}
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-y-0 right-0 z-20 flex w-3 cursor-ew-resize items-center justify-center rounded-r-lg"
        >
          <span className="h-4 w-[3px] rounded-full bg-current opacity-0 transition-opacity group-hover/bar:opacity-75" />
        </div>
      ) : null}
    </div>
  );
});
