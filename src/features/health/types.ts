import type { ExerciseItem, WorkoutExerciseEntry, WorkoutLog } from "@/db/schema";
import type { NormalizedBodyMetric, WellnessSummary } from "@/lib/wellness";
import { toDateOnly } from "@/lib/utils";

export type BodyMetricItem = NormalizedBodyMetric;
export type WellnessSummaryData = WellnessSummary;

export interface ExerciseLibraryItem {
  id: string;
  name: string;
  category: string;
  muscleGroup: string | null;
  defaultUnit: string;
  note: string | null;
  createdAt: string;
}

export interface WorkoutLogItem {
  id: string;
  workoutDate: string;
  title: string;
  durationMin: number;
  calories: number | null;
  exercises: WorkoutExerciseEntry[];
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export function serializeExercise(row: ExerciseItem): ExerciseLibraryItem {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    muscleGroup: row.muscleGroup ?? null,
    defaultUnit: row.defaultUnit,
    note: row.note ?? null,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export function serializeWorkoutLog(row: WorkoutLog): WorkoutLogItem {
  return {
    id: row.id,
    workoutDate: toDateOnly(row.workoutDate),
    title: row.title,
    durationMin: row.durationMin,
    calories: row.calories ?? null,
    exercises: Array.isArray(row.exercises) ? row.exercises : [],
    note: row.note ?? null,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export const EXERCISE_CATEGORIES = ["力量", "有氧", "核心", "柔韧", "其他"] as const;
export const EXERCISE_UNITS = ["次", "分钟", "秒", "公里", "组"] as const;
