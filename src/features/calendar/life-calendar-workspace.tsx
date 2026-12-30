"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  CalendarCheck2,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Copy,
  Loader2,
  PanelRightOpen,
  RotateCcw,
  StickyNote,
} from "lucide-react";
import { toast } from "sonner";
import { Cover } from "@/components/media/cover";
import { Button } from "@/components/ui/button";
import { useContextMenu } from "@/components/ui/context-menu";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { apiFetch, jsonBody } from "@/lib/client-api";
import {
  DEFAULT_LIFE_CALENDAR_PREFS,
  deriveCalendarMetrics,
  type LifeCalendarPrefs,
} from "@/lib/life-calendar-prefs";
import { cn } from "@/lib/utils";
import { LifeCalendarPrefsPopover } from "./life-calendar-prefs-popover";
import {
  LIFE_CALENDAR_CATEGORIES,
  LIFE_CALENDAR_CATEGORY_MAP,
  collapseDayCellEvents,
  monthRangeForCalendar,
  shiftMonthKey,
  type LifeCalendarCategory,
  type LifeCalendarCellEvent,
  type LifeCalendarEvent,
  type LifeCalendarMonthPayload,
} from "./types";

const WEEKDAYS_MONDAY = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const WEEKDAYS_SUNDAY = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function formatMonthHeading(monthKey: string): string {
  const [y, m] = monthKey.split("-");
  return `${y} 年 ${Number(m)} 月`;
}

function formatDayHeading(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  const date = new Date(Date.UTC(y, m - 1, d));
  const weekday = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][date.getUTCDay()];
  return `${m} 月 ${d} 日 · ${weekday}`;
}

export function LifeCalendarWorkspace({
  initialPayload,
  initialPrefs = DEFAULT_LIFE_CALENDAR_PREFS,
}: {
  initialPayload: LifeCalendarMonthPayload;
  initialPrefs?: LifeCalendarPrefs;
}) {
  const router = useRouter();
  const { openContextMenu } = useContextMenu();
  const [payload, setPayload] = useState<LifeCalendarMonthPayload>(initialPayload);
  const [prefs, setPrefs] = useState<LifeCalendarPrefs>(initialPrefs);
  const [prefsSaveState, setPrefsSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [loading, setLoading] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const { month, todayYmd } = initialPayload;
    if (todayYmd.startsWith(`${month}-`)) return todayYmd;
    return `${month}-01`;
  });
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState<LifeCalendarCategory[]>([]);
  const [expandedWeeks, setExpandedWeeks] = useState<Record<string, boolean>>({});

  const prefsSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefsSaveSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (prefsSaveTimerRef.current) clearTimeout(prefsSaveTimerRef.current);
    };
  }, []);

  const persistPrefs = useCallback(async (target: LifeCalendarPrefs, seq: number) => {
    try {
      await apiFetch<LifeCalendarPrefs>("/api/life-calendar/prefs", {
        method: "PUT",
        ...jsonBody(target),
      });
      if (seq === prefsSaveSeqRef.current) {
        setPrefsSaveState("saved");
      }
    } catch (error) {
      if (seq === prefsSaveSeqRef.current) {
        setPrefsSaveState("idle");
      }
      toast.error(error instanceof Error ? error.message : "保存日历配置失败");
    }
  }, []);

  function updatePrefs(patch: Partial<LifeCalendarPrefs>) {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      setPrefsSaveState("saving");
      const seq = ++prefsSaveSeqRef.current;
      if (prefsSaveTimerRef.current) clearTimeout(prefsSaveTimerRef.current);
      prefsSaveTimerRef.current = setTimeout(() => {
        prefsSaveTimerRef.current = null;
        void persistPrefs(next, seq);
      }, 350);
      return next;
    });
    if (patch.weekStart && patch.weekStart !== prefs.weekStart) {
      setExpandedWeeks({});
    }
  }

  function resetPrefs() {
    const next = { ...DEFAULT_LIFE_CALENDAR_PREFS };
    setPrefs(next);
    setExpandedWeeks({});
    setPrefsSaveState("saving");
    const seq = ++prefsSaveSeqRef.current;
    if (prefsSaveTimerRef.current) {
      clearTimeout(prefsSaveTimerRef.current);
      prefsSaveTimerRef.current = null;
    }
    void persistPrefs(next, seq);
  }

  const metrics = useMemo(
    () => deriveCalendarMetrics(prefs.cellMinHeight, prefs.barFontSize),
    [prefs.barFontSize, prefs.cellMinHeight],
  );
  const weekdays = prefs.weekStart === "sunday" ? WEEKDAYS_SUNDAY : WEEKDAYS_MONDAY;

  const activeCategorySet = useMemo(() => new Set(selectedCategories), [selectedCategories]);
  const grid = useMemo(
    () => monthRangeForCalendar(payload.month, prefs.weekStart),
    [payload.month, prefs.weekStart],
  );

  const weeks = useMemo(
    () => Array.from({ length: 6 }, (_, i) => grid.days.slice(i * 7, (i + 1) * 7)),
    [grid.days],
  );

  const filteredEvents = useMemo(() => {
    if (activeCategorySet.size === 0) return payload.events;
    return payload.events.filter((ev) => activeCategorySet.has(ev.category));
  }, [activeCategorySet, payload.events]);

  // Keep raw unmerged events per day for the detail drawer
  const eventsByDate = useMemo(() => {
    const map = new Map<string, LifeCalendarEvent[]>();
    for (const ev of filteredEvents) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [filteredEvents]);

  // Deduplicate same archive item on the same day for calendar cells
  const cellEventsByDate = useMemo(() => {
    const map = new Map<string, LifeCalendarCellEvent[]>();
    for (const [date, list] of eventsByDate.entries()) {
      map.set(date, collapseDayCellEvents(list));
    }
    return map;
  }, [eventsByDate]);

  const selectedDayEvents = useMemo(
    () => eventsByDate.get(selectedDate) ?? [],
    [eventsByDate, selectedDate],
  );

  const selectedDayCategorySummary = useMemo(() => {
    const counts = new Map<LifeCalendarCategory, number>();
    for (const ev of selectedDayEvents) {
      counts.set(ev.category, (counts.get(ev.category) ?? 0) + 1);
    }
    return LIFE_CALENDAR_CATEGORIES.filter((c) => (counts.get(c.key) ?? 0) > 0).map((c) => ({
      ...c,
      count: counts.get(c.key) ?? 0,
    }));
  }, [selectedDayEvents]);

  const activeModuleCount = useMemo(
    () =>
      LIFE_CALENDAR_CATEGORIES.filter((c) => (payload.countsByCategory[c.key] ?? 0) > 0).length,
    [payload.countsByCategory],
  );

  const abortRef = useRef<AbortController | null>(null);
  const reqSeqRef = useRef(0);

  const loadMonth = useCallback(async (targetMonth: string, nextSelectedYmd?: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++reqSeqRef.current;

    setLoading(true);
    try {
      const next = await apiFetch<LifeCalendarMonthPayload>(
        `/api/life-calendar?month=${encodeURIComponent(targetMonth)}`,
        { signal: controller.signal },
      );
      if (seq !== reqSeqRef.current) return;
      setPayload(next);
      setExpandedWeeks({});
      const fallbackDay = next.todayYmd.startsWith(`${next.month}-`)
        ? next.todayYmd
        : `${next.month}-01`;
      setSelectedDate(nextSelectedYmd ?? fallbackDay);
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", `/calendar?month=${next.month}`);
      }
    } catch (error) {
      if ((error as { name?: string })?.name === "AbortError") return;
      toast.error(error instanceof Error ? error.message : "加载月份失败");
    } finally {
      if (seq === reqSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  const handleSelectDay = useCallback(
    (ymd: string, inMonth: boolean) => {
      if (!inMonth && loading) return;
      setSelectedDate(ymd);
      setSheetOpen(true);
      if (!inMonth) {
        void loadMonth(ymd.slice(0, 7), ymd);
      }
    },
    [loading, loadMonth],
  );

  const handleToggleWeekExpand = useCallback((weekKey: string) => {
    setExpandedWeeks((prev) => ({
      ...prev,
      [weekKey]: !prev[weekKey],
    }));
  }, []);

  function toggleCategory(key: LifeCalendarCategory) {
    setSelectedCategories((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  }

  const todayMonth = payload.todayYmd.slice(0, 7);

  return (
    <div className="fade-up space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="display text-3xl leading-[1.1] sm:text-[2.5rem]">人生日历</h1>
          <p className="mt-2 text-sm text-muted">
            将每天在本系统中的所有记录统一收进同一张日历，点击日期查看完整明细。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-line bg-surface px-1.5 py-1">
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              disabled={loading}
              onClick={() => void loadMonth(shiftMonthKey(payload.month, -1))}
              aria-label="上一个月"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <span className="min-w-[116px] text-center text-sm font-semibold tabular-nums text-ink">
              {loading ? (
                <span className="inline-flex items-center gap-1.5 text-muted">
                  <Loader2 className="size-3.5 animate-spin" />
                  加载中…
                </span>
              ) : (
                formatMonthHeading(payload.month)
              )}
            </span>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              disabled={loading}
              onClick={() => void loadMonth(shiftMonthKey(payload.month, 1))}
              aria-label="下一个月"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loading}
            onClick={() => {
              if (payload.month === todayMonth) {
                setSelectedDate(payload.todayYmd);
                setSheetOpen(true);
              } else {
                void loadMonth(todayMonth, payload.todayYmd);
              }
            }}
          >
            <RotateCcw className="size-3.5" />
            今天
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setSheetOpen(true)}
          >
            <PanelRightOpen className="size-3.5" />
            当日明细
          </Button>

          <LifeCalendarPrefsPopover
            prefs={prefs}
            saveState={prefsSaveState}
            onChange={updatePrefs}
            onReset={resetPrefs}
          />
        </div>
      </header>

      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <section className="grid shrink-0 grid-cols-3 gap-3 sm:min-w-[360px]">
          <div className="surface-card px-4 py-3">
            <p className="text-xs text-muted">本月总事件</p>
            <p className="display mt-1 text-2xl tabular-nums">{payload.totalEvents}</p>
          </div>
          <div className="surface-card px-4 py-3">
            <p className="text-xs text-muted">有记录天数</p>
            <p className="display mt-1 text-2xl tabular-nums">{payload.activeDaysCount}</p>
          </div>
          <div className="surface-card px-4 py-3">
            <p className="text-xs text-muted">涉及模块</p>
            <p className="display mt-1 text-2xl tabular-nums">{activeModuleCount}</p>
          </div>
        </section>

        <section className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategories([])}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              selectedCategories.length === 0
                ? "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent)]"
                : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink",
            )}
          >
            <span>全部</span>
            <span className="text-[11px] tabular-nums opacity-80">{payload.totalEvents}</span>
          </button>

          {LIFE_CALENDAR_CATEGORIES.map((cat) => {
            const active = activeCategorySet.has(cat.key);
            const count = payload.countsByCategory[cat.key] ?? 0;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => toggleCategory(cat.key)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-line-strong bg-surface-2 text-ink ring-1 ring-[var(--line-strong)]"
                    : "border-line bg-surface text-ink-soft hover:border-line-strong hover:text-ink",
                  count === 0 && !active && "opacity-55",
                )}
              >
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: cat.color }}
                />
                <span>{cat.label}</span>
                <span className="text-[11px] tabular-nums text-muted">{count}</span>
              </button>
            );
          })}
        </section>
      </div>

      {/* Wide scalable calendar body matching Tasks Calendar dimensions & presets */}
      <div
        className="mx-auto w-full transition-[max-width] duration-200"
        style={{ maxWidth: prefs.widthPercent < 100 ? `${prefs.widthPercent}%` : undefined }}
      >
        <section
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
            {weeks.map((weekDays, weekIdx) => {
              const weekKey = weekDays[0]?.ymd ?? String(weekIdx);
              const isExpanded = prefs.defaultExpandAll || Boolean(expandedWeeks[weekKey]);

              return (
                <div
                  key={weekKey}
                  className={cn(
                    "grid grid-cols-7 divide-x transition-[min-height] duration-200",
                    prefs.stylePreset === "notion" ? "divide-line/60" : "divide-line",
                  )}
                  style={{ minHeight: `${prefs.cellMinHeight}px` }}
                >
                  {weekDays.map((day, colIdx) => {
                    const isWeekendCol =
                      prefs.weekStart === "sunday"
                        ? colIdx === 0 || colIdx === 6
                        : colIdx === 5 || colIdx === 6;
                    return (
                      <CalendarDayCell
                        key={day.ymd}
                        day={day}
                        weekKey={weekKey}
                        dayEvents={cellEventsByDate.get(day.ymd)}
                        isToday={day.ymd === payload.todayYmd}
                        isSelected={day.ymd === selectedDate && sheetOpen}
                        isWeekendCol={isWeekendCol}
                        isExpanded={isExpanded}
                        maxVisible={metrics.maxMonthLanes}
                        barHeight={metrics.barHeight}
                        barRowGap={metrics.barRowGap}
                        barFontSize={prefs.barFontSize}
                        showEventBadges={prefs.showEventBadges}
                        defaultExpandAll={prefs.defaultExpandAll}
                        stylePreset={prefs.stylePreset}
                        cellMinHeight={prefs.cellMinHeight}
                        onSelect={handleSelectDay}
                        onToggleExpand={handleToggleWeekExpand}
                        onContextMenuDay={(event, ymd, inMonth) => {
                          openContextMenu(event, {
                            title: formatDayHeading(ymd),
                            subtitle: ymd,
                            items: [
                              {
                                type: "item",
                                label: "查看当日明细",
                                icon: <PanelRightOpen />,
                                onSelect: () => handleSelectDay(ymd, inMonth),
                              },
                              {
                                type: "item",
                                label: "前往待办规划",
                                icon: <CalendarCheck2 />,
                                onSelect: () => router.push("/tasks"),
                              },
                              {
                                type: "item",
                                label: "查看当日闪念",
                                icon: <StickyNote />,
                                onSelect: () => router.push(`/memos?date=${ymd}`),
                              },
                            ],
                          });
                        }}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Right-side Day Inspection Drawer (unmerged full detail list) */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="right" className="w-[min(100vw,30rem)]">
          <SheetHeader>
            <div className="flex items-start justify-between gap-3 pr-8">
              <div>
                <p className="text-xs tabular-nums text-muted">{selectedDate}</p>
                <SheetTitle className="mt-0.5 text-lg">
                  {formatDayHeading(selectedDate)}
                </SheetTitle>
              </div>
              <span className="mt-1 shrink-0 rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-xs tabular-nums text-muted">
                {selectedDayEvents.length} 条记录
              </span>
            </div>

            {selectedDayCategorySummary.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {selectedDayCategorySummary.map((cat) => (
                  <span
                    key={cat.key}
                    className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-2/60 px-2 py-0.5 text-[11px] tabular-nums text-ink-soft"
                  >
                    <span
                      className="size-1.5 rounded-full"
                      style={{ backgroundColor: cat.color }}
                    />
                    {cat.label} {cat.count}
                  </span>
                ))}
              </div>
            ) : null}
          </SheetHeader>

          <SheetBody>
            {selectedDayEvents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line px-4 py-12 text-center">
                <CalendarRange className="mx-auto size-7 text-muted/60" />
                <p className="mt-2.5 text-sm font-medium text-ink-soft">这一天暂时没有记录</p>
                <p className="mt-1 text-xs text-muted">
                  {selectedCategories.length > 0
                    ? "可尝试清除上方筛选条件查看全部模块。"
                    : "所有兴趣档案、待办、Memo、习惯与消费记录都会自动汇聚到这里。"}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {selectedDayEvents.map((ev) => {
                  const catMeta = LIFE_CALENDAR_CATEGORY_MAP[ev.category];
                  return (
                    <Link
                      key={ev.id}
                      href={ev.href}
                      onContextMenu={(e) => {
                        openContextMenu(e, {
                          title: ev.title,
                          subtitle: catMeta.label,
                          items: [
                            {
                              type: "item",
                              label: "前往详情",
                              icon: <ArrowUpRight />,
                              onSelect: () => router.push(ev.href),
                            },
                            {
                              type: "item",
                              label: "复制标题",
                              icon: <Copy />,
                              onSelect: () => {
                                void navigator.clipboard.writeText(ev.title);
                                toast.success("已复制标题");
                              },
                            },
                          ],
                        });
                      }}
                      className="group flex items-start gap-3 rounded-xl border border-line bg-surface-2/40 p-3 transition-colors hover:border-line-strong hover:bg-surface-2/75"
                    >
                      <span
                        className="mt-1.5 h-8 w-1 shrink-0 rounded-full"
                        style={{ backgroundColor: ev.accentColor }}
                      />

                      {ev.coverUrl ? (
                        <Cover
                          src={ev.coverUrl}
                          title={ev.title}
                          type={ev.mediaType ?? "movie"}
                          className="h-12 w-9 shrink-0 rounded-md"
                          sizes="36px"
                        />
                      ) : null}

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium" style={{ color: ev.accentColor }}>
                              {catMeta.label}
                            </span>
                            {ev.badge ? (
                              <span className="rounded border border-line bg-surface px-1.5 py-px text-[11px] tabular-nums text-ink-soft">
                                {ev.badge}
                              </span>
                            ) : null}
                          </div>
                          <span className="shrink-0 tabular-nums">{ev.time ?? "全天"}</span>
                        </div>

                        <p className="line-clamp-2 text-sm font-medium leading-snug text-ink group-hover:text-[var(--accent)]">
                          {ev.title}
                        </p>

                        {ev.subtitle ? (
                          <p className="line-clamp-2 text-xs text-muted">{ev.subtitle}</p>
                        ) : null}
                      </div>

                      <ArrowUpRight className="mt-1 size-3.5 shrink-0 text-muted/40 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--accent)]" />
                    </Link>
                  );
                })}
              </div>
            )}
          </SheetBody>

          <SheetFooter className="grid grid-cols-2 gap-2 sm:flex-none">
            <Button asChild size="sm" variant="outline" className="w-full">
              <Link href="/tasks">
                <CalendarCheck2 className="size-3.5" />
                安排待办
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline" className="w-full">
              <Link href={`/memos?date=${selectedDate}`}>
                <StickyNote className="size-3.5" />
                写一条 Memo
              </Link>
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}

const CalendarDayCell = memo(function CalendarDayCell({
  day,
  weekKey,
  dayEvents,
  isToday,
  isSelected,
  isWeekendCol,
  isExpanded,
  maxVisible,
  barHeight,
  barRowGap,
  barFontSize,
  showEventBadges,
  defaultExpandAll,
  stylePreset,
  cellMinHeight,
  onSelect,
  onToggleExpand,
  onContextMenuDay,
}: {
  day: { ymd: string; dayNum: number; inMonth: boolean };
  weekKey: string;
  dayEvents?: LifeCalendarCellEvent[];
  isToday: boolean;
  isSelected: boolean;
  isWeekendCol: boolean;
  isExpanded: boolean;
  maxVisible: number;
  barHeight: number;
  barRowGap: number;
  barFontSize: number;
  showEventBadges: boolean;
  defaultExpandAll: boolean;
  stylePreset: LifeCalendarPrefs["stylePreset"];
  cellMinHeight: number;
  onSelect: (ymd: string, inMonth: boolean) => void;
  onToggleExpand: (weekKey: string) => void;
  onContextMenuDay: (event: React.MouseEvent, ymd: string, inMonth: boolean) => void;
}) {
  const list = dayEvents ?? [];
  const hasOverflow = list.length > maxVisible;
  const visibleEvents = isExpanded ? list : list.slice(0, maxVisible);
  const overflowCount = Math.max(0, list.length - maxVisible);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(day.ymd, day.inMonth)}
      onContextMenu={(e) => onContextMenuDay(e, day.ymd, day.inMonth)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(day.ymd, day.inMonth);
        }
      }}
      style={{ minHeight: `${cellMinHeight}px` }}
      className={cn(
        "group relative flex cursor-pointer flex-col justify-between p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] sm:p-2.5",
        stylePreset === "weekend_tint" && isWeekendCol
          ? day.inMonth
            ? "bg-emerald-500/[0.11] dark:bg-emerald-400/[0.11]"
            : "bg-emerald-500/[0.05] text-muted/60 dark:bg-emerald-400/[0.05]"
          : !day.inMonth &&
              (stylePreset === "notion"
                ? "text-muted/45"
                : "bg-surface-2/35 text-muted/60"),
        stylePreset === "weekend_tint" &&
          isToday &&
          !isWeekendCol &&
          "bg-[color-mix(in_srgb,var(--accent)_6%,transparent)]",
        isSelected
          ? "bg-[color-mix(in_srgb,var(--accent)_8%,var(--surface))] ring-1 ring-inset ring-[var(--accent)]"
          : "hover:bg-surface-2/60",
      )}
    >
      <div className="space-y-1.5">
        <div className="flex w-full items-center justify-between gap-1">
          <span
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-full text-sm font-medium tabular-nums",
              isToday
                ? "bg-[var(--accent)] font-semibold text-white"
                : isSelected
                  ? "font-semibold text-[var(--accent)]"
                  : "text-ink-soft",
            )}
          >
            {day.dayNum}
          </span>
          {list.length > 0 ? (
            <span className="text-xs tabular-nums text-muted">{list.length}</span>
          ) : null}
        </div>

        <div className="flex w-full flex-col" style={{ gap: `${barRowGap}px` }}>
          {visibleEvents.map((ev) => (
            <div
              key={ev.id}
              style={{
                minHeight: `${barHeight}px`,
                fontSize: `${barFontSize}px`,
                backgroundColor: `color-mix(in srgb, ${ev.accentColor} 12%, transparent)`,
                borderColor: `color-mix(in srgb, ${ev.accentColor} 26%, transparent)`,
              }}
              className="flex items-center gap-1.5 rounded-lg border px-2 py-1 leading-snug text-ink shadow-2xs"
            >
              <span
                className="size-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: ev.accentColor }}
              />
              <span className="min-w-0 flex-1 truncate font-medium">{ev.title}</span>
              {showEventBadges && ev.badge ? (
                <span className="hidden shrink-0 rounded border border-line/70 bg-surface/80 px-1.5 py-px text-[11px] tabular-nums text-muted sm:inline">
                  {ev.badge}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      {!defaultExpandAll && hasOverflow ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleExpand(weekKey);
          }}
          className="relative z-10 mt-2 self-start rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums text-muted transition-colors hover:bg-surface-2 hover:text-ink"
        >
          {isExpanded ? "收起" : `+${overflowCount} 项`}
        </button>
      ) : null}
    </div>
  );
});
