import type { FocusArea, GoalStatus, KeyResult, ProjectStatus } from "@/db/schema";
import type { GoalWithDetails, ProjectDetailBundle, ProjectWithStats } from "@/lib/goals";
import { serializeTask, type TaskItem } from "@/features/tasks/types";
import { clamp, toDateOnly } from "@/lib/utils";

export interface FocusAreaItem {
  id: string;
  name: string;
  description: string | null;
  color: string;
  icon: string | null;
  sortOrder: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface KeyResultItem {
  id: string;
  goalId: string;
  title: string;
  startValue: number;
  currentValue: number;
  targetValue: number;
  unit: string;
  weight: number;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface GoalItem {
  id: string;
  areaId: string | null;
  area: FocusAreaItem | null;
  title: string;
  description: string | null;
  status: GoalStatus;
  timeframe: string | null;
  startDate: string | null;
  targetDate: string | null;
  isLongTerm: boolean;
  progress: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  keyResults: KeyResultItem[];
  projectCount: number;
  taskTotal: number;
  taskDone: number;
}

export interface ProjectItem {
  id: string;
  areaId: string | null;
  area: FocusAreaItem | null;
  goalId: string | null;
  goal: { id: string; title: string; status: GoalStatus } | null;
  title: string;
  description: string | null;
  status: ProjectStatus;
  color: string;
  startDate: string | null;
  dueDate: string | null;
  isLongTerm: boolean;
  completedAt: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  taskStats: {
    total: number;
    done: number;
    open: number;
    progress: number;
  };
}

export interface ProjectDetailItem extends ProjectItem {
  tasks: TaskItem[];
}

export function serializeFocusArea(area: FocusArea): FocusAreaItem {
  return {
    ...area,
    createdAt: new Date(area.createdAt).toISOString(),
    updatedAt: new Date(area.updatedAt).toISOString(),
  };
}

export function serializeKeyResult(kr: KeyResult): KeyResultItem {
  return {
    ...kr,
    startValue: Number(kr.startValue) || 0,
    currentValue: Number(kr.currentValue) || 0,
    targetValue: Number(kr.targetValue) || 0,
    createdAt: new Date(kr.createdAt).toISOString(),
    updatedAt: new Date(kr.updatedAt).toISOString(),
  };
}

export function serializeGoal(goal: GoalWithDetails): GoalItem {
  return {
    id: goal.id,
    areaId: goal.areaId,
    area: goal.area ? serializeFocusArea(goal.area) : null,
    title: goal.title,
    description: goal.description,
    status: goal.status,
    timeframe: goal.timeframe,
    startDate: goal.startDate ? toDateOnly(goal.startDate) || null : null,
    targetDate: goal.targetDate ? toDateOnly(goal.targetDate) || null : null,
    isLongTerm: Boolean(goal.isLongTerm),
    progress: goal.progress,
    completedAt: goal.completedAt ? new Date(goal.completedAt).toISOString() : null,
    createdAt: new Date(goal.createdAt).toISOString(),
    updatedAt: new Date(goal.updatedAt).toISOString(),
    keyResults: (goal.keyResults ?? []).map(serializeKeyResult),
    projectCount: goal.projectCount ?? 0,
    taskTotal: goal.taskTotal ?? 0,
    taskDone: goal.taskDone ?? 0,
  };
}

export function serializeProject(project: ProjectWithStats): ProjectItem {
  return {
    id: project.id,
    areaId: project.areaId,
    area: project.area ? serializeFocusArea(project.area) : null,
    goalId: project.goalId,
    goal: project.goal ?? null,
    title: project.title,
    description: project.description,
    status: project.status,
    color: project.color,
    startDate: project.startDate ? toDateOnly(project.startDate) || null : null,
    dueDate: project.dueDate ? toDateOnly(project.dueDate) || null : null,
    isLongTerm: Boolean(project.isLongTerm),
    completedAt: project.completedAt ? new Date(project.completedAt).toISOString() : null,
    sortOrder: project.sortOrder,
    createdAt: new Date(project.createdAt).toISOString(),
    updatedAt: new Date(project.updatedAt).toISOString(),
    taskStats: project.taskStats,
  };
}

export function serializeProjectDetail(detail: ProjectDetailBundle): ProjectDetailItem {
  return {
    ...serializeProject(detail),
    tasks: (detail.tasks ?? []).map(serializeTask),
  };
}

export function formatGoalProjectDateRange(
  startDate: string | null,
  endDate: string | null,
  isLongTerm: boolean,
): string | null {
  if (isLongTerm) {
    return startDate ? `${startDate} → 长期` : "长期进行";
  }
  if (startDate && endDate) return `${startDate} → ${endDate}`;
  if (endDate) return `截止 ${endDate}`;
  if (startDate) return `开始 ${startDate}`;
  return null;
}

export function computeKeyResultPercent(
  kr: Pick<KeyResultItem, "startValue" | "currentValue" | "targetValue">,
): number {
  if (kr.targetValue === kr.startValue) {
    return kr.currentValue >= kr.targetValue ? 100 : 0;
  }
  return Math.round(
    clamp((kr.currentValue - kr.startValue) / (kr.targetValue - kr.startValue), 0, 1) * 100,
  );
}

export const AREA_COLOR_PRESETS = [
  { label: "海洋蓝", value: "#007AFF" },
  { label: "翡翠绿", value: "#34C759" },
  { label: "琥珀橙", value: "#FF9500" },
  { label: "珊瑚红", value: "#FF3B30" },
  { label: "星云紫", value: "#AF52DE" },
  { label: "樱花粉", value: "#FF2D55" },
  { label: "青碧色", value: "#32ADE6" },
] as const;

export const GOAL_STATUS_META: Record<GoalStatus, { label: string; toneClass: string }> = {
  active: {
    label: "进行中",
    toneClass:
      "border-[var(--primitive-info-border)] bg-[var(--primitive-info-surface)] text-[var(--apple-blue)]",
  },
  completed: {
    label: "已达成",
    toneClass:
      "border-[var(--primitive-success-border)] bg-[var(--primitive-success-surface)] text-[var(--primitive-success)]",
  },
  paused: {
    label: "已暂停",
    toneClass:
      "border-[var(--primitive-warning-border)] bg-[var(--primitive-warning-surface)] text-[var(--apple-orange)]",
  },
  archived: {
    label: "已归档",
    toneClass: "border-line bg-surface-2 text-muted",
  },
};

export const PROJECT_STATUS_META: Record<ProjectStatus, { label: string; toneClass: string }> = {
  planned: {
    label: "规划中",
    toneClass: "border-line bg-surface-2 text-ink-soft",
  },
  active: {
    label: "推进中",
    toneClass:
      "border-[var(--primitive-info-border)] bg-[var(--primitive-info-surface)] text-[var(--apple-blue)]",
  },
  on_hold: {
    label: "搁置",
    toneClass:
      "border-[var(--primitive-warning-border)] bg-[var(--primitive-warning-surface)] text-[var(--apple-orange)]",
  },
  completed: {
    label: "已完成",
    toneClass:
      "border-[var(--primitive-success-border)] bg-[var(--primitive-success-surface)] text-[var(--primitive-success)]",
  },
  archived: {
    label: "已归档",
    toneClass: "border-line bg-surface-2 text-muted",
  },
};
