import type { MediaType } from "@/db/schema";
import type { CalendarWeekStart } from "@/lib/task-calendar-prefs";

export type LifeCalendarCategory =
  | "archive"
  | "tasks"
  | "memos"
  | "docs"
  | "habits"
  | "reviews"
  | "finance"
  | "assets"
  | "health"
  | "focus";

export interface LifeCalendarCategoryMeta {
  key: LifeCalendarCategory;
  label: string;
  color: string;
}

export const LIFE_CALENDAR_CATEGORIES: readonly LifeCalendarCategoryMeta[] = [
  { key: "archive", label: "兴趣档案", color: "var(--apple-pink)" },
  { key: "tasks", label: "待办任务", color: "var(--apple-blue)" },
  { key: "memos", label: "Memos", color: "var(--apple-orange)" },
  { key: "docs", label: "长文档", color: "#5856d6" },
  { key: "habits", label: "习惯打卡", color: "var(--apple-green)" },
  { key: "reviews", label: "周期复盘", color: "var(--apple-purple)" },
  { key: "finance", label: "财务账单", color: "var(--apple-teal)" },
  { key: "assets", label: "物品购入", color: "#a2845e" },
  { key: "health", label: "健康运动", color: "var(--apple-red)" },
  { key: "focus", label: "专注金币", color: "#eab308" },
] as const;

export const LIFE_CALENDAR_CATEGORY_MAP: Record<
  LifeCalendarCategory,
  LifeCalendarCategoryMeta
> = Object.fromEntries(
  LIFE_CALENDAR_CATEGORIES.map((c) => [c.key, c]),
) as Record<LifeCalendarCategory, LifeCalendarCategoryMeta>;

export interface LifeCalendarEvent {
  id: string;
  date: string;
  time: string | null;
  category: LifeCalendarCategory;
  title: string;
  subtitle?: string | null;
  badge?: string | null;
  href: string;
  coverUrl?: string | null;
  mediaType?: MediaType | null;
  accentColor: string;
  sortKey: number;
  dedupeKey?: string | null;
  itemTitle?: string | null;
  logKind?: string | null;
  progressTo?: number | null;
}

export interface LifeCalendarCellEvent extends LifeCalendarEvent {
  mergedCount: number;
}

export interface LifeCalendarMonthPayload {
  month: string;
  todayYmd: string;
  gridStart: string;
  gridEnd: string;
  events: LifeCalendarEvent[];
  countsByCategory: Record<LifeCalendarCategory, number>;
  activeDaysCount: number;
  totalEvents: number;
}

export function isValidMonthKey(raw: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(raw)) return false;
  const m = Number(raw.slice(5, 7));
  return m >= 1 && m <= 12;
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

function formatUtcYmd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Compute a Monday- or Sunday-first 6-week (42-day) grid spanning the target `YYYY-MM` month.
 */
export function monthRangeForCalendar(
  monthKey: string,
  weekStart: CalendarWeekStart = "monday",
): {
  monthStart: string;
  monthEnd: string;
  gridStart: string;
  gridEnd: string;
  days: Array<{ ymd: string; inMonth: boolean; dayNum: number }>;
} {
  const [yStr, mStr] = monthKey.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const firstMs = Date.UTC(year, monthIdx, 1);
  const lastDayDate = new Date(Date.UTC(year, monthIdx + 1, 0));
  const monthStart = formatUtcYmd(firstMs);
  const monthEnd = formatUtcYmd(lastDayDate.getTime());

  const utcDay = new Date(firstMs).getUTCDay(); // Sunday = 0 .. Saturday = 6
  const firstWeekday = weekStart === "sunday" ? utcDay : (utcDay + 6) % 7;
  const gridStartMs = firstMs - firstWeekday * 86_400_000;

  const days: Array<{ ymd: string; inMonth: boolean; dayNum: number }> = [];
  for (let i = 0; i < 42; i += 1) {
    const ms = gridStartMs + i * 86_400_000;
    const ymd = formatUtcYmd(ms);
    days.push({
      ymd,
      inMonth: ymd.startsWith(`${monthKey}-`),
      dayNum: Number(ymd.slice(8, 10)),
    });
  }

  return {
    monthStart,
    monthEnd,
    gridStart: days[0]!.ymd,
    gridEnd: days[41]!.ymd,
    days,
  };
}

/**
 * Collapse multiple same-day events for the same archive entry into a single calendar cell item
 * while preserving full details for the day inspection drawer.
 */
export function collapseDayCellEvents(
  dayEvents: LifeCalendarEvent[],
): LifeCalendarCellEvent[] {
  const archiveGroups = new Map<string, LifeCalendarEvent[]>();
  for (const ev of dayEvents) {
    if (ev.category !== "archive") continue;
    const key = ev.dedupeKey || ev.href;
    const group = archiveGroups.get(key);
    if (group) group.push(ev);
    else archiveGroups.set(key, [ev]);
  }

  const seenArchiveKeys = new Set<string>();
  const result: LifeCalendarCellEvent[] = [];

  for (const ev of dayEvents) {
    if (ev.category !== "archive") {
      result.push({ ...ev, mergedCount: 1 });
      continue;
    }

    const key = ev.dedupeKey || ev.href;
    if (seenArchiveKeys.has(key)) continue;
    seenArchiveKeys.add(key);

    const group = archiveGroups.get(key)!;
    if (group.length === 1) {
      result.push({ ...ev, mergedCount: 1 });
      continue;
    }

    const itemTitle =
      group.find((g) => g.itemTitle?.trim())?.itemTitle?.trim() || ev.title;
    const coverUrl = group.find((g) => g.coverUrl)?.coverUrl ?? ev.coverUrl;
    const mediaType = group.find((g) => g.mediaType)?.mediaType ?? ev.mediaType;

    const episodes = group
      .filter((g) => g.logKind === "episode_watch" && typeof g.progressTo === "number")
      .map((g) => g.progressTo as number);
    const pages = group
      .filter((g) => g.logKind === "read_session" && typeof g.progressTo === "number")
      .map((g) => g.progressTo as number);
    const hasReview = group.some((g) => g.id.startsWith("archive-review-"));

    let badge: string;
    if (episodes.length > 0) {
      const minEp = Math.min(...episodes);
      const maxEp = Math.max(...episodes);
      badge =
        minEp < maxEp
          ? `第 ${minEp}~${maxEp} 集`
          : `第 ${minEp} 集 · ×${group.length}`;
    } else if (pages.length > 0) {
      const maxPage = Math.max(...pages);
      badge = `读至 ${maxPage} 页 · ×${group.length}`;
    } else if (hasReview) {
      badge = `×${group.length} · 含长评`;
    } else {
      badge = `×${group.length}`;
    }

    result.push({
      ...ev,
      title: itemTitle,
      badge,
      coverUrl,
      mediaType,
      mergedCount: group.length,
    });
  }

  return result;
}
