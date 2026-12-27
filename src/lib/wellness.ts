import { desc, eq, gte } from "drizzle-orm";
import type { z } from "zod";
import { getDb, schema, type DB } from "@/db";
import type { BodyMetric, ExerciseItem, WorkoutLog } from "@/db/schema";
import { toDateOnly, todayISO } from "@/lib/utils";
import type {
  bodyMetricUpsertSchema,
  exerciseCreateSchema,
  workoutLogCreateSchema,
  workoutLogUpdateSchema,
} from "@/lib/validation";

export interface NormalizedBodyMetric {
  id: string;
  recordedOn: string;
  weightKg: number | null;
  bodyFatPct: number | null;
  sleepHours: number | null;
  restingHr: number | null;
  steps: number | null;
  waterMl: number | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WellnessSummary {
  latestWeightKg: number | null;
  weightDeltaKg: number | null;
  latestBodyFatPct: number | null;
  avgSleep7d: number | null;
  avgSteps7d: number | null;
  todayMetric: NormalizedBodyMetric | null;
  workoutsThisMonth: number;
  workoutMinutesThisMonth: number;
  workoutCaloriesThisMonth: number;
  exerciseCount: number;
}

export const DEFAULT_EXERCISES: Array<{
  name: string;
  category: string;
  muscleGroup: string;
  defaultUnit: string;
  note: string;
}> = [
  { name: "深蹲", category: "力量", muscleGroup: "下肢 / 臀腿", defaultUnit: "次", note: "杠铃或自重深蹲，注意膝盖方向与核心稳定" },
  { name: "硬拉", category: "力量", muscleGroup: "后链 / 背部", defaultUnit: "次", note: "保持脊柱中立，髋关节主导发力" },
  { name: "卧推", category: "力量", muscleGroup: "胸部 / 三头", defaultUnit: "次", note: "肩胛骨收紧下沉，控制下放节奏" },
  { name: "引体向上", category: "力量", muscleGroup: "背部 / 二头", defaultUnit: "次", note: "背部先发力沉肩启动" },
  { name: "俯卧撑", category: "力量", muscleGroup: "胸部 / 核心", defaultUnit: "次", note: "身体成直线，避免塌腰" },
  { name: "哑铃推举", category: "力量", muscleGroup: "肩部", defaultUnit: "次", note: "站姿或坐姿推举，避免过度顶腰" },
  { name: "平板支撑", category: "核心", muscleGroup: "腹横肌 / 核心", defaultUnit: "秒", note: "匀速呼吸，骨盆保持中立" },
  { name: "卷腹", category: "核心", muscleGroup: "腹直肌", defaultUnit: "次", note: "下背部贴地，发力收紧腹部" },
  { name: "户外跑步", category: "有氧", muscleGroup: "心肺 / 下肢", defaultUnit: "公里", note: "可记录里程与配速时长" },
  { name: "室内骑行", category: "有氧", muscleGroup: "心肺 / 股四头肌", defaultUnit: "分钟", note: "动感单车或骑行台有氧训练" },
  { name: "跳绳", category: "有氧", muscleGroup: "心肺 / 小腿", defaultUnit: "次", note: "前脚掌轻落地，腕部发力" },
  { name: "拉伸放松", category: "柔韧", muscleGroup: "全身", defaultUnit: "分钟", note: "训练后静态拉伸与泡沫轴放松" },
];

function parseNullableNum(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function toNullableNumericStr(val: number | null | undefined): string | null {
  if (val === null || val === undefined) return null;
  return String(val);
}

function shiftYmd(ymd: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return todayISO();
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) + deltaDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

export function normalizeBodyMetricRow(row: BodyMetric): NormalizedBodyMetric {
  return {
    id: row.id,
    recordedOn: toDateOnly(row.recordedOn),
    weightKg: parseNullableNum(row.weightKg),
    bodyFatPct: parseNullableNum(row.bodyFatPct),
    sleepHours: parseNullableNum(row.sleepHours),
    restingHr: row.restingHr ?? null,
    steps: row.steps ?? null,
    waterMl: row.waterMl ?? null,
    note: row.note ?? null,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export function computeWellnessSummary(
  metrics: NormalizedBodyMetric[],
  workouts: WorkoutLog[],
  exerciseCount: number,
  todayYmd = todayISO(),
): WellnessSummary {
  const sorted = [...metrics].sort((a, b) => b.recordedOn.localeCompare(a.recordedOn));
  const todayMetric = sorted.find((m) => m.recordedOn === todayYmd) ?? null;

  const weightEntries = sorted.filter((m) => m.weightKg !== null);
  const latestWeightKg = weightEntries[0]?.weightKg ?? null;
  const prevWeightKg = weightEntries[1]?.weightKg ?? null;
  const weightDeltaKg =
    latestWeightKg !== null && prevWeightKg !== null
      ? Math.round((latestWeightKg - prevWeightKg) * 100) / 100
      : null;

  const latestBodyFatPct = sorted.find((m) => m.bodyFatPct !== null)?.bodyFatPct ?? null;

  const cutoff7d = shiftYmd(todayYmd, -6);
  const recent7d = sorted.filter((m) => m.recordedOn >= cutoff7d && m.recordedOn <= todayYmd);

  const sleepVals = recent7d.map((m) => m.sleepHours).filter((v): v is number => v !== null);
  const avgSleep7d =
    sleepVals.length > 0
      ? Math.round((sleepVals.reduce((s, v) => s + v, 0) / sleepVals.length) * 10) / 10
      : null;

  const stepVals = recent7d.map((m) => m.steps).filter((v): v is number => v !== null);
  const avgSteps7d =
    stepVals.length > 0
      ? Math.round(stepVals.reduce((s, v) => s + v, 0) / stepVals.length)
      : null;

  const monthPrefix = todayYmd.slice(0, 7);
  let workoutsThisMonth = 0;
  let workoutMinutesThisMonth = 0;
  let workoutCaloriesThisMonth = 0;

  for (const w of workouts) {
    const wDate = toDateOnly(w.workoutDate);
    if (wDate.startsWith(monthPrefix)) {
      workoutsThisMonth += 1;
      workoutMinutesThisMonth += w.durationMin;
      workoutCaloriesThisMonth += w.calories ?? 0;
    }
  }

  return {
    latestWeightKg,
    weightDeltaKg,
    latestBodyFatPct,
    avgSleep7d,
    avgSteps7d,
    todayMetric,
    workoutsThisMonth,
    workoutMinutesThisMonth,
    workoutCaloriesThisMonth,
    exerciseCount,
  };
}

export async function listBodyMetrics(
  days = 30,
  todayYmd = todayISO(),
  dbOverride?: DB,
): Promise<NormalizedBodyMetric[]> {
  const db = dbOverride ?? (await getDb());
  const clampedDays = Math.max(1, Math.min(365, Math.floor(days)));
  const startDate = shiftYmd(todayYmd, -(clampedDays - 1));
  const rows = await db
    .select()
    .from(schema.bodyMetrics)
    .where(gte(schema.bodyMetrics.recordedOn, startDate))
    .orderBy(desc(schema.bodyMetrics.recordedOn));

  return rows.map(normalizeBodyMetricRow);
}

export async function upsertBodyMetric(
  input: z.infer<typeof bodyMetricUpsertSchema>,
  dbOverride?: DB,
): Promise<NormalizedBodyMetric> {
  const db = dbOverride ?? (await getDb());
  const recordedOn = input.recordedOn ?? todayISO();

  const updateSet: Partial<typeof schema.bodyMetrics.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.weightKg !== undefined) updateSet.weightKg = toNullableNumericStr(input.weightKg);
  if (input.bodyFatPct !== undefined) updateSet.bodyFatPct = toNullableNumericStr(input.bodyFatPct);
  if (input.sleepHours !== undefined) updateSet.sleepHours = toNullableNumericStr(input.sleepHours);
  if (input.restingHr !== undefined) updateSet.restingHr = input.restingHr;
  if (input.steps !== undefined) updateSet.steps = input.steps;
  if (input.waterMl !== undefined) updateSet.waterMl = input.waterMl;
  if (input.note !== undefined) updateSet.note = input.note;

  const [saved] = await db
    .insert(schema.bodyMetrics)
    .values({
      recordedOn,
      weightKg: toNullableNumericStr(input.weightKg ?? null),
      bodyFatPct: toNullableNumericStr(input.bodyFatPct ?? null),
      sleepHours: toNullableNumericStr(input.sleepHours ?? null),
      restingHr: input.restingHr ?? null,
      steps: input.steps ?? null,
      waterMl: input.waterMl ?? null,
      note: input.note ?? null,
    })
    .onConflictDoUpdate({
      target: schema.bodyMetrics.recordedOn,
      set: updateSet,
    })
    .returning();

  return normalizeBodyMetricRow(saved);
}

export async function listExercises(dbOverride?: DB): Promise<ExerciseItem[]> {
  const db = dbOverride ?? (await getDb());
  return db
    .select()
    .from(schema.exerciseLibrary)
    .orderBy(schema.exerciseLibrary.category, schema.exerciseLibrary.name);
}

export async function seedDefaultExercises(
  dbOverride?: DB,
): Promise<{ inserted: number; total: number }> {
  const db = dbOverride ?? (await getDb());
  const insertedRows = await db
    .insert(schema.exerciseLibrary)
    .values(DEFAULT_EXERCISES)
    .onConflictDoNothing({ target: schema.exerciseLibrary.name })
    .returning({ id: schema.exerciseLibrary.id });

  const all = await listExercises(db);
  return { inserted: insertedRows.length, total: all.length };
}

export async function createExercise(
  input: z.infer<typeof exerciseCreateSchema>,
  dbOverride?: DB,
): Promise<ExerciseItem> {
  const db = dbOverride ?? (await getDb());
  const [created] = await db
    .insert(schema.exerciseLibrary)
    .values({
      name: input.name,
      category: input.category,
      muscleGroup: input.muscleGroup ?? null,
      defaultUnit: input.defaultUnit,
      note: input.note ?? null,
    })
    .returning();
  return created;
}

export async function deleteExercise(id: string, dbOverride?: DB): Promise<boolean> {
  const db = dbOverride ?? (await getDb());
  const [deleted] = await db
    .delete(schema.exerciseLibrary)
    .where(eq(schema.exerciseLibrary.id, id))
    .returning({ id: schema.exerciseLibrary.id });
  return Boolean(deleted);
}

export async function listWorkoutLogs(
  limit = 50,
  dbOverride?: DB,
): Promise<WorkoutLog[]> {
  const db = dbOverride ?? (await getDb());
  const clampedLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  return db
    .select()
    .from(schema.workoutLogs)
    .orderBy(desc(schema.workoutLogs.workoutDate), desc(schema.workoutLogs.createdAt))
    .limit(clampedLimit);
}

export async function createWorkoutLog(
  input: z.infer<typeof workoutLogCreateSchema>,
  dbOverride?: DB,
): Promise<WorkoutLog> {
  const db = dbOverride ?? (await getDb());
  const [created] = await db
    .insert(schema.workoutLogs)
    .values({
      workoutDate: input.workoutDate,
      title: input.title,
      durationMin: input.durationMin,
      calories: input.calories ?? null,
      exercises: input.exercises,
      note: input.note ?? null,
    })
    .returning();
  return created;
}

export async function updateWorkoutLog(
  id: string,
  input: z.infer<typeof workoutLogUpdateSchema>,
  dbOverride?: DB,
): Promise<WorkoutLog | null> {
  const db = dbOverride ?? (await getDb());
  const [updated] = await db
    .update(schema.workoutLogs)
    .set({
      ...(input.workoutDate !== undefined ? { workoutDate: input.workoutDate } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.durationMin !== undefined ? { durationMin: input.durationMin } : {}),
      ...(input.calories !== undefined ? { calories: input.calories } : {}),
      ...(input.exercises !== undefined ? { exercises: input.exercises } : {}),
      ...(input.note !== undefined ? { note: input.note } : {}),
      updatedAt: new Date(),
    })
    .where(eq(schema.workoutLogs.id, id))
    .returning();
  return updated ?? null;
}

export async function deleteWorkoutLog(id: string, dbOverride?: DB): Promise<boolean> {
  const db = dbOverride ?? (await getDb());
  const [deleted] = await db
    .delete(schema.workoutLogs)
    .where(eq(schema.workoutLogs.id, id))
    .returning({ id: schema.workoutLogs.id });
  return Boolean(deleted);
}

export async function getWellnessOverview(
  days = 30,
  todayYmd = todayISO(),
  dbOverride?: DB,
): Promise<{
  metrics: NormalizedBodyMetric[];
  exercises: ExerciseItem[];
  workouts: WorkoutLog[];
  summary: WellnessSummary;
}> {
  const [metrics, exercises, workouts] = await Promise.all([
    listBodyMetrics(days, todayYmd, dbOverride),
    listExercises(dbOverride),
    listWorkoutLogs(80, dbOverride),
  ]);

  const summary = computeWellnessSummary(metrics, workouts, exercises.length, todayYmd);
  return { metrics, exercises, workouts, summary };
}
