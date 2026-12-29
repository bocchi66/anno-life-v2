import type { TaskPriority, TaskRecurrenceRule, TaskStatus } from "@/db/schema";
import type { TaskWithSubtasks } from "@/lib/tasks";
import { toDateOnly } from "@/lib/utils";

export type TaskViewMode = "calendar" | "list" | "quadrant" | "board";
export type CalendarZoom = "month" | "week" | "day";

export interface TaskSubtaskItem {
  id: string;
  taskId: string;
  title: string;
  completed: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface TaskItem {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  tags: string[];
  isAllDay: boolean;
  startDate: string | null;
  dueDate: string | null;
  startAt: string | null;
  endAt: string | null;
  completedAt: string | null;
  recurrenceRule: TaskRecurrenceRule | null;
  recurrenceParentId: string | null;
  sortOrder: number;
  projectId: string | null;
  goalId: string | null;
  linkedItemId: string | null;
  createdAt: string;
  updatedAt: string;
  subtasks: TaskSubtaskItem[];
}

export function serializeTask(task: TaskWithSubtasks): TaskItem {
  return {
    ...task,
    startDate: task.startDate ? toDateOnly(task.startDate) || null : null,
    dueDate: task.dueDate ? toDateOnly(task.dueDate) || null : null,
    startAt: task.startAt ? new Date(task.startAt).toISOString() : null,
    endAt: task.endAt ? new Date(task.endAt).toISOString() : null,
    completedAt: task.completedAt ? new Date(task.completedAt).toISOString() : null,
    createdAt: new Date(task.createdAt).toISOString(),
    updatedAt: new Date(task.updatedAt).toISOString(),
    subtasks: (task.subtasks ?? []).map((sub) => ({
      ...sub,
      createdAt: new Date(sub.createdAt).toISOString(),
    })),
  };
}

export const PRIORITY_META: Record<
  TaskPriority,
  {
    label: string;
    short: string;
    quadrantTitle: string;
    quadrantHint: string;
    dotColor: string;
    pillClass: string;
  }
> = {
  p1: {
    label: "P1 · 重要且紧急",
    short: "P1",
    quadrantTitle: "重要且紧急",
    quadrantHint: "立即优先处理",
    dotColor: "var(--apple-red)",
    pillClass:
      "border-[var(--primitive-destructive-border)] bg-[var(--primitive-destructive-surface)] text-[var(--apple-red)]",
  },
  p2: {
    label: "P2 · 重要不紧急",
    short: "P2",
    quadrantTitle: "重要不紧急",
    quadrantHint: "计划安排推进",
    dotColor: "var(--apple-orange)",
    pillClass:
      "border-[var(--primitive-warning-border)] bg-[var(--primitive-warning-surface)] text-[var(--apple-orange)]",
  },
  p3: {
    label: "P3 · 紧急不重要",
    short: "P3",
    quadrantTitle: "紧急不重要",
    quadrantHint: "快速处理或委托",
    dotColor: "var(--apple-blue)",
    pillClass:
      "border-[var(--primitive-info-border)] bg-[var(--primitive-info-surface)] text-[var(--apple-blue)]",
  },
  p4: {
    label: "P4 · 不紧急不重要",
    short: "P4",
    quadrantTitle: "不紧急不重要",
    quadrantHint: "有空再处理",
    dotColor: "var(--muted)",
    pillClass: "border-line bg-surface-2 text-muted",
  },
};

export const STATUS_META: Record<TaskStatus, { label: string; toneClass: string }> = {
  todo: {
    label: "待办",
    toneClass: "border-line bg-surface-2 text-ink-soft",
  },
  in_progress: {
    label: "进行中",
    toneClass: "border-[var(--primitive-info-border)] bg-[var(--primitive-info-surface)] text-[var(--apple-blue)]",
  },
  done: {
    label: "已完成",
    toneClass: "border-[var(--primitive-success-border)] bg-[var(--primitive-success-surface)] text-[var(--primitive-success)]",
  },
  cancelled: {
    label: "已取消",
    toneClass: "border-line bg-surface-2 text-muted line-through",
  },
};

export function formatRecurrenceLabel(rule?: TaskRecurrenceRule | null): string | null {
  if (!rule) return null;
  const interval = rule.interval > 1 ? `每 ${rule.interval} ` : "每";
  const unit = rule.freq === "daily" ? "天" : rule.freq === "weekly" ? "周" : "月";
  return `${interval}${unit}`;
}

export function toHm(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatTimeRange(task: Pick<TaskItem, "isAllDay" | "startAt" | "endAt">): string | null {
  if (task.isAllDay || !task.startAt) return null;
  const start = toHm(task.startAt);
  const end = toHm(task.endAt);
  if (!start) return null;
  return end ? `${start}–${end}` : start;
}

export function combineDateAndTimeIso(ymd: string, hm: string): string | null {
  if (!ymd || !hm) return null;
  const d = new Date(`${ymd}T${hm}:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function addDaysYmd(ymd: string, delta: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + delta));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function addMonthsYmd(ymd: string, deltaMonths: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const y = Number(m[1]);
  const mon = Number(m[2]) - 1 + deltaMonths;
  const targetYear = y + Math.floor(mon / 12);
  const targetMon = ((mon % 12) + 12) % 12;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${targetYear}-${pad(targetMon + 1)}-01`;
}

export function startOfWeek(
  ymd: string,
  weekStart: "monday" | "sunday" = "monday",
): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const offset = weekStart === "sunday" ? dt.getUTCDay() : (dt.getUTCDay() + 6) % 7;
  return addDaysYmd(ymd, -offset);
}

export function startOfWeekMonday(ymd: string): string {
  return startOfWeek(ymd, "monday");
}

export function monthGridDays(
  year: number,
  monthIndex0: number,
  weekStart: "monday" | "sunday" = "monday",
): Array<{ ymd: string; inMonth: boolean; day: number }> {
  const pad = (n: number) => String(n).padStart(2, "0");
  const firstYmd = `${year}-${pad(monthIndex0 + 1)}-01`;
  const startYmd = startOfWeek(firstYmd, weekStart);
  return Array.from({ length: 42 }, (_, idx) => {
    const ymd = addDaysYmd(startYmd, idx);
    const [, mStr, dStr] = ymd.split("-");
    return {
      ymd,
      inMonth: Number(mStr) - 1 === monthIndex0,
      day: Number(dStr),
    };
  });
}

export function diffDaysYmd(fromYmd: string, toYmd: string): number {
  const mFrom = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromYmd);
  const mTo = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toYmd);
  if (!mFrom || !mTo) return 0;
  const ms =
    Date.UTC(Number(mTo[1]), Number(mTo[2]) - 1, Number(mTo[3])) -
    Date.UTC(Number(mFrom[1]), Number(mFrom[2]) - 1, Number(mFrom[3]));
  return Math.round(ms / 86_400_000);
}

export function getTaskDateSpan(
  task: Pick<TaskItem, "startDate" | "dueDate">,
): { start: string; end: string } | null {
  const rawStart = task.startDate ? toDateOnly(task.startDate) : "";
  const rawEnd = task.dueDate ? toDateOnly(task.dueDate) : "";
  if (!rawStart && !rawEnd) return null;
  const start = rawStart || rawEnd;
  const end = rawEnd || rawStart;
  return start <= end ? { start, end } : { start: end, end: start };
}

export function formatTaskDateSpan(
  task: Pick<TaskItem, "startDate" | "dueDate">,
  compact = false,
): string | null {
  const span = getTaskDateSpan(task);
  if (!span) return null;
  const fmt = (ymd: string) => (compact ? ymd.slice(5) : ymd);
  return span.start === span.end ? fmt(span.start) : `${fmt(span.start)} → ${fmt(span.end)}`;
}

export interface PlacedWeekTask {
  task: TaskItem;
  lane: number;
  colStart: number;
  colSpan: number;
  startsInWeek: boolean;
  endsInWeek: boolean;
  spanStart: string;
  spanEnd: string;
}

const PRIORITY_SORT: Record<TaskPriority, number> = { p1: 0, p2: 1, p3: 2, p4: 3 };

/**
 * Packs multi-day and single-day tasks onto non-overlapping horizontal lanes
 * for an ordered list of calendar day strings (`YYYY-MM-DD`).
 */
export function packWeekTaskLanes(tasks: TaskItem[], weekDays: string[]): PlacedWeekTask[] {
  if (weekDays.length === 0) return [];
  const weekStart = weekDays[0]!;
  const weekEnd = weekDays[weekDays.length - 1]!;
  const dayCount = weekDays.length;

  interface Candidate {
    task: TaskItem;
    colStart: number;
    colEnd: number;
    startsInWeek: boolean;
    endsInWeek: boolean;
    spanStart: string;
    spanEnd: string;
  }

  const candidates: Candidate[] = [];
  for (const task of tasks) {
    if (task.status === "cancelled") continue;
    const span = getTaskDateSpan(task);
    if (!span) continue;
    if (span.end < weekStart || span.start > weekEnd) continue;

    const clampedStart = span.start < weekStart ? weekStart : span.start;
    const clampedEnd = span.end > weekEnd ? weekEnd : span.end;
    const colStart = Math.max(0, Math.min(dayCount - 1, diffDaysYmd(weekStart, clampedStart)));
    const colEnd = Math.max(colStart, Math.min(dayCount - 1, diffDaysYmd(weekStart, clampedEnd)));

    candidates.push({
      task,
      colStart,
      colEnd,
      startsInWeek: span.start >= weekStart,
      endsInWeek: span.end <= weekEnd,
      spanStart: span.start,
      spanEnd: span.end,
    });
  }

  candidates.sort((a, b) => {
    if (a.colStart !== b.colStart) return a.colStart - b.colStart;
    const spanDiff = b.colEnd - b.colStart - (a.colEnd - a.colStart);
    if (spanDiff !== 0) return spanDiff;
    const priDiff = (PRIORITY_SORT[a.task.priority] ?? 9) - (PRIORITY_SORT[b.task.priority] ?? 9);
    if (priDiff !== 0) return priDiff;
    return a.task.createdAt.localeCompare(b.task.createdAt);
  });

  const laneEnds: number[] = [];
  const placed: PlacedWeekTask[] = [];

  for (const item of candidates) {
    let assignedLane = laneEnds.findIndex((lastCol) => lastCol < item.colStart);
    if (assignedLane === -1) {
      assignedLane = laneEnds.length;
      laneEnds.push(item.colEnd);
    } else {
      laneEnds[assignedLane] = item.colEnd;
    }

    placed.push({
      task: item.task,
      lane: assignedLane,
      colStart: item.colStart,
      colSpan: item.colEnd - item.colStart + 1,
      startsInWeek: item.startsInWeek,
      endsInWeek: item.endsInWeek,
      spanStart: item.spanStart,
      spanEnd: item.spanEnd,
    });
  }

  return placed;
}
