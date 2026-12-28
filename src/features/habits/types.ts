import { serializeFocusArea, type FocusAreaItem } from "@/features/goals/types";
import type { HabitFrequencyType, HabitOverviewStats, HabitWithProgress } from "@/lib/habits";

export type { HabitFrequencyType };

export interface HabitDayCellItem {
  date: string;
  count: number;
  done: boolean;
  note: string | null;
}

export interface HabitItem {
  id: string;
  areaId: string | null;
  area: FocusAreaItem | null;
  title: string;
  description: string | null;
  frequencyType: HabitFrequencyType;
  targetPerPeriod: number;
  targetDays: number[];
  unit: string | null;
  color: string;
  icon: string | null;
  sortOrder: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  todayCount: number;
  todayNote: string | null;
  todayDone: boolean;
  weekCount: number;
  weekDone: boolean;
  monthCount: number;
  monthDone: boolean;
  currentStreak: number;
  longestStreak: number;
  completionRate30d: number;
  totalCheckIns: number;
  recentLogs: HabitDayCellItem[];
}

export type HabitOverviewStatsData = HabitOverviewStats;

function normalizeFrequencyType(raw: string): HabitFrequencyType {
  if (raw === "weekly" || raw === "monthly") return raw;
  return "daily";
}

export function serializeHabit(habit: HabitWithProgress): HabitItem {
  return {
    id: habit.id,
    areaId: habit.areaId,
    area: habit.area ? serializeFocusArea(habit.area) : null,
    title: habit.title,
    description: habit.description,
    frequencyType: normalizeFrequencyType(habit.frequencyType),
    targetPerPeriod: habit.targetPerPeriod,
    targetDays: habit.targetDays ?? [],
    unit: habit.unit ?? null,
    color: habit.color,
    icon: habit.icon ?? null,
    sortOrder: habit.sortOrder,
    archived: habit.archived,
    createdAt: new Date(habit.createdAt).toISOString(),
    updatedAt: new Date(habit.updatedAt).toISOString(),
    todayCount: habit.todayCount,
    todayNote: habit.todayNote,
    todayDone: habit.todayDone,
    weekCount: habit.weekCount,
    weekDone: habit.weekDone,
    monthCount: habit.monthCount,
    monthDone: habit.monthDone,
    currentStreak: habit.currentStreak,
    longestStreak: habit.longestStreak,
    completionRate30d: habit.completionRate30d,
    totalCheckIns: habit.totalCheckIns,
    recentLogs: habit.recentLogs,
  };
}

export function habitStreakUnit(frequencyType: HabitFrequencyType): string {
  if (frequencyType === "monthly") return "月";
  if (frequencyType === "weekly") return "周";
  return "天";
}

export function formatHabitFrequency(
  habit: Pick<HabitItem, "frequencyType" | "targetPerPeriod" | "unit">,
): string {
  const unit = habit.unit?.trim() || "次";
  if (habit.frequencyType === "monthly") return `每月 ${habit.targetPerPeriod} ${unit}`;
  if (habit.frequencyType === "weekly") return `每周 ${habit.targetPerPeriod} ${unit}`;
  return `每日 ${habit.targetPerPeriod} ${unit}`;
}

export const HABIT_COLOR_PRESETS = [
  { label: "翡翠绿", value: "#34C759" },
  { label: "海洋蓝", value: "#007AFF" },
  { label: "琥珀橙", value: "#FF9500" },
  { label: "樱花粉", value: "#FF2D55" },
  { label: "星云紫", value: "#AF52DE" },
  { label: "青碧色", value: "#32ADE6" },
  { label: "珊瑚红", value: "#FF3B30" },
] as const;
