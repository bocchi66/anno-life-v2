"use client";

import { memo, useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarCheck2,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RotateCcw,
  StickyNote,
} from "lucide-react";
import { toast } from "sonner";
import { Cover } from "@/components/media/cover";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import {
  LIFE_CALENDAR_CATEGORIES,
  LIFE_CALENDAR_CATEGORY_MAP,
  monthRangeForCalendar,
  shiftMonthKey,
  type LifeCalendarCategory,
  type LifeCalendarEvent,
  type LifeCalendarMonthPayload,
} from "./types";

const WEEKDAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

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
}: {
  initialPayload: LifeCalendarMonthPayload;
}) {
  const [payload, setPayload] = useState<LifeCalendarMonthPayload>(initialPayload);
  const [loading, setLoading] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const { month, todayYmd } = initialPayload;
    if (todayYmd.startsWith(`${month}-`)) return todayYmd;
    return `${month}-01`;
  });
  const [selectedCategories, setSelectedCategories] = useState<LifeCalendarCategory[]>([]);

  const activeCategorySet = useMemo(() => new Set(selectedCategories), [selectedCategories]);
  const grid = useMemo(() => monthRangeForCalendar(payload.month), [payload.month]);

  const filteredEvents = useMemo(() => {
    if (activeCategorySet.size === 0) return payload.events;
    return payload.events.filter((ev) => activeCategorySet.has(ev.category));
  }, [activeCategorySet, payload.events]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, LifeCalendarEvent[]>();
    for (const ev of filteredEvents) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [filteredEvents]);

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
      if (!inMonth) {
        void loadMonth(ymd.slice(0, 7), ymd);
      }
    },
    [loading, loadMonth],
  );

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
          <p className="eyebrow">LIFE CALENDAR · CHRONICLE</p>
          <h1 className="display mt-1.5 text-3xl leading-[1.1] sm:text-[2.5rem]">人生日历</h1>
          <p className="mt-2 text-sm text-muted">
            将你每天在本系统中的所有记录——兴趣档案、待办、Memos、文档、习惯、复盘、财务、物品、健康与专注——统一收进同一张月历。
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
              } else {
                void loadMonth(todayMonth, payload.todayYmd);
              }
            }}
          >
            <RotateCcw className="size-3.5" />
            今天
          </Button>
        </div>
      </header>

      <section className="grid grid-cols-3 gap-3 sm:max-w-lg">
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
          <span className="font-mono text-[11px] opacity-80">{payload.totalEvents}</span>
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
              <span className="font-mono text-[11px] text-muted">{count}</span>
            </button>
          );
        })}
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_380px]">
        <section className="surface-card overflow-hidden">
          <div className="grid grid-cols-7 border-b border-line bg-surface-2/50">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="py-2.5 text-center text-xs font-medium tracking-wide text-muted"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {grid.days.map((day, idx) => (
              <CalendarDayCell
                key={day.ymd}
                day={day}
                idx={idx}
                dayEvents={eventsByDate.get(day.ymd)}
                isToday={day.ymd === payload.todayYmd}
                isSelected={day.ymd === selectedDate}
                onSelect={handleSelectDay}
              />
            ))}
          </div>
        </section>

        <aside className="surface-card space-y-4 p-5 lg:sticky lg:top-8">
          <div className="border-b border-line pb-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="eyebrow">{selectedDate}</p>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-ink">
                  {formatDayHeading(selectedDate)}
                </h2>
              </div>
              <span className="rounded-full border border-line bg-surface-2 px-2.5 py-0.5 font-mono text-xs text-muted">
                {selectedDayEvents.length} 条记录
              </span>
            </div>

            {selectedDayCategorySummary.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {selectedDayCategorySummary.map((cat) => (
                  <span
                    key={cat.key}
                    className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-2/60 px-2 py-0.5 text-[11px] text-ink-soft"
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
          </div>

          {selectedDayEvents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line px-4 py-10 text-center">
              <CalendarRange className="mx-auto size-7 text-muted/60" />
              <p className="mt-2.5 text-sm font-medium text-ink-soft">这一天暂时没有记录</p>
              <p className="mt-1 text-xs text-muted">
                {selectedCategories.length > 0
                  ? "可尝试清除上方筛选条件查看全部模块。"
                  : "所有兴趣档案、待办、Memo、习惯与消费记录都会自动汇聚到这里。"}
              </p>
            </div>
          ) : (
            <div className="max-h-[62vh] space-y-2.5 overflow-y-auto pr-0.5">
              {selectedDayEvents.map((ev) => {
                const catMeta = LIFE_CALENDAR_CATEGORY_MAP[ev.category];
                return (
                  <Link
                    key={ev.id}
                    href={ev.href}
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
                            <span className="rounded border border-line bg-surface px-1.5 py-px text-[11px] text-ink-soft">
                              {ev.badge}
                            </span>
                          ) : null}
                        </div>
                        <span className="shrink-0 font-mono">
                          {ev.time ?? "全天"}
                        </span>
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

          <div className="grid grid-cols-2 gap-2 border-t border-line pt-3">
            <Button asChild size="sm" variant="outline">
              <Link href="/tasks">
                <CalendarCheck2 className="size-3.5" />
                安排待办
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={`/memos?date=${selectedDate}`}>
                <StickyNote className="size-3.5" />
                写一条 Memo
              </Link>
            </Button>
          </div>
        </aside>
      </div>
    </div>
  );
}

const CalendarDayCell = memo(function CalendarDayCell({
  day,
  idx,
  dayEvents,
  isToday,
  isSelected,
  onSelect,
}: {
  day: { ymd: string; dayNum: number; inMonth: boolean };
  idx: number;
  dayEvents?: LifeCalendarEvent[];
  isToday: boolean;
  isSelected: boolean;
  onSelect: (ymd: string, inMonth: boolean) => void;
}) {
  const list = dayEvents ?? [];
  const visibleEvents = list.slice(0, 3);
  const overflowCount = list.length - visibleEvents.length;

  return (
    <button
      type="button"
      onClick={() => onSelect(day.ymd, day.inMonth)}
      className={cn(
        "group flex min-h-[108px] flex-col border-b border-r border-line p-2 text-left transition-colors sm:min-h-[122px]",
        (idx + 1) % 7 === 0 && "border-r-0",
        idx >= 35 && "border-b-0",
        !day.inMonth && "bg-surface-2/35 opacity-55",
        isSelected
          ? "bg-[color-mix(in_srgb,var(--accent)_8%,var(--surface))] ring-1 ring-inset ring-[var(--accent)]"
          : "hover:bg-surface-2/60",
      )}
    >
      <div className="mb-1.5 flex w-full items-center justify-between gap-1">
        <span
          className={cn(
            "inline-flex size-6 items-center justify-center rounded-full font-mono text-xs tabular-nums",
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
          <span className="font-mono text-[11px] text-muted">{list.length}</span>
        ) : null}
      </div>

      <div className="w-full space-y-1">
        {visibleEvents.map((ev) => (
          <div
            key={ev.id}
            className="flex items-center gap-1 rounded px-1 py-0.5 text-[11px] leading-tight text-ink-soft"
            style={{
              backgroundColor: `color-mix(in srgb, ${ev.accentColor} 11%, transparent)`,
            }}
          >
            <span
              className="size-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: ev.accentColor }}
            />
            <span className="min-w-0 flex-1 truncate">{ev.title}</span>
          </div>
        ))}
        {overflowCount > 0 ? (
          <p className="px-1 font-mono text-[11px] text-muted">+{overflowCount} 项</p>
        ) : null}
      </div>
    </button>
  );
});
