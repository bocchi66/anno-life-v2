import type { MediaType } from "@/db/schema";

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
 * Compute a Monday-first 6-week (42-day) grid spanning the target `YYYY-MM` month.
 */
export function monthRangeForCalendar(monthKey: string): {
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

  const firstWeekday = (new Date(firstMs).getUTCDay() + 6) % 7; // Monday = 0 .. Sunday = 6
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
