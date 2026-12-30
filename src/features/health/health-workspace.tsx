"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  Dumbbell,
  Edit3,
  HeartPulse,
  Moon,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { WorkoutExerciseEntry } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { useContextMenu } from "@/components/ui/context-menu";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import {
  EXERCISE_CATEGORIES,
  EXERCISE_UNITS,
  type BodyMetricItem,
  type ExerciseLibraryItem,
  type WellnessSummaryData,
  type WorkoutLogItem,
} from "./types";

type TrendMetricKey = "weightKg" | "sleepHours" | "steps";

interface WorkoutDraftRow {
  exerciseId: string;
  name: string;
  sets: string;
  reps: string;
  weightKg: string;
  durationMin: string;
  distanceKm: string;
  note: string;
}

function emptyDraftRow(): WorkoutDraftRow {
  return {
    exerciseId: "",
    name: "",
    sets: "",
    reps: "",
    weightKg: "",
    durationMin: "",
    distanceKm: "",
    note: "",
  };
}

function formatExerciseSummary(ex: WorkoutExerciseEntry): string {
  const parts: string[] = [ex.name];
  if (ex.sets && ex.reps) parts.push(`${ex.sets}×${ex.reps}`);
  else if (ex.sets) parts.push(`${ex.sets}组`);
  else if (ex.reps) parts.push(`${ex.reps}次`);
  if (ex.weightKg !== null && ex.weightKg !== undefined) parts.push(`${ex.weightKg}kg`);
  if (ex.durationMin !== null && ex.durationMin !== undefined) parts.push(`${ex.durationMin}分`);
  if (ex.distanceKm !== null && ex.distanceKm !== undefined) parts.push(`${ex.distanceKm}km`);
  return parts.join(" ");
}

export function HealthWorkspace({
  todayYmd,
  initialMetrics,
  initialExercises,
  initialWorkouts,
  initialSummary,
}: {
  todayYmd: string;
  initialMetrics: BodyMetricItem[];
  initialExercises: ExerciseLibraryItem[];
  initialWorkouts: WorkoutLogItem[];
  initialSummary: WellnessSummaryData;
}) {
  const { openContextMenu } = useContextMenu();
  const [activeTab, setActiveTab] = useState<"metrics" | "workouts" | "exercises">("metrics");
  const [metrics, setMetrics] = useState<BodyMetricItem[]>(initialMetrics);
  const [exercises, setExercises] = useState<ExerciseLibraryItem[]>(initialExercises);
  const [workouts, setWorkouts] = useState<WorkoutLogItem[]>(initialWorkouts);
  const [summary, setSummary] = useState<WellnessSummaryData>(initialSummary);

  // Quick metric form
  const initialToday = initialMetrics.find((m) => m.recordedOn === todayYmd);
  const [recordedOn, setRecordedOn] = useState(todayYmd);
  const [weightKg, setWeightKg] = useState(
    initialToday?.weightKg !== null && initialToday?.weightKg !== undefined
      ? String(initialToday.weightKg)
      : "",
  );
  const [bodyFatPct, setBodyFatPct] = useState(
    initialToday?.bodyFatPct !== null && initialToday?.bodyFatPct !== undefined
      ? String(initialToday.bodyFatPct)
      : "",
  );
  const [sleepHours, setSleepHours] = useState(
    initialToday?.sleepHours !== null && initialToday?.sleepHours !== undefined
      ? String(initialToday.sleepHours)
      : "",
  );
  const [restingHr, setRestingHr] = useState(
    initialToday?.restingHr !== null && initialToday?.restingHr !== undefined
      ? String(initialToday.restingHr)
      : "",
  );
  const [steps, setSteps] = useState(
    initialToday?.steps !== null && initialToday?.steps !== undefined
      ? String(initialToday.steps)
      : "",
  );
  const [waterMl, setWaterMl] = useState(
    initialToday?.waterMl !== null && initialToday?.waterMl !== undefined
      ? String(initialToday.waterMl)
      : "",
  );
  const [metricNote, setMetricNote] = useState(initialToday?.note ?? "");
  const [savingMetric, setSavingMetric] = useState(false);
  const [trendKey, setTrendKey] = useState<TrendMetricKey>("weightKg");

  // Workout dialog state
  const [workoutDialogOpen, setWorkoutDialogOpen] = useState(false);
  const [editingWorkout, setEditingWorkout] = useState<WorkoutLogItem | null>(null);
  const [workoutDate, setWorkoutDate] = useState(todayYmd);
  const [workoutTitle, setWorkoutTitle] = useState("");
  const [workoutDuration, setWorkoutDuration] = useState("45");
  const [workoutCalories, setWorkoutCalories] = useState("");
  const [workoutNote, setWorkoutNote] = useState("");
  const [draftExercises, setDraftExercises] = useState<WorkoutDraftRow[]>([emptyDraftRow()]);
  const [savingWorkout, setSavingWorkout] = useState(false);
  const [deletingWorkout, setDeletingWorkout] = useState<WorkoutLogItem | null>(null);
  const [deleteWorkoutBusy, setDeleteWorkoutBusy] = useState(false);

  // Exercise library state
  const [exerciseCatFilter, setExerciseCatFilter] = useState<string>("全部");
  const [exerciseDialogOpen, setExerciseDialogOpen] = useState(false);
  const [exName, setExName] = useState("");
  const [exCategory, setExCategory] = useState<string>("力量");
  const [exMuscle, setExMuscle] = useState("");
  const [exUnit, setExUnit] = useState<string>("次");
  const [exNote, setExNote] = useState("");
  const [savingExercise, setSavingExercise] = useState(false);
  const [seedingPresets, setSeedingPresets] = useState(false);
  const [deletingExercise, setDeletingExercise] = useState<ExerciseLibraryItem | null>(null);
  const [deleteExerciseBusy, setDeleteExerciseBusy] = useState(false);

  function loadDateIntoForm(ymd: string, list = metrics) {
    setRecordedOn(ymd);
    const found = list.find((m) => m.recordedOn === ymd);
    setWeightKg(found?.weightKg !== null && found?.weightKg !== undefined ? String(found.weightKg) : "");
    setBodyFatPct(
      found?.bodyFatPct !== null && found?.bodyFatPct !== undefined ? String(found.bodyFatPct) : "",
    );
    setSleepHours(
      found?.sleepHours !== null && found?.sleepHours !== undefined ? String(found.sleepHours) : "",
    );
    setRestingHr(
      found?.restingHr !== null && found?.restingHr !== undefined ? String(found.restingHr) : "",
    );
    setSteps(found?.steps !== null && found?.steps !== undefined ? String(found.steps) : "");
    setWaterMl(found?.waterMl !== null && found?.waterMl !== undefined ? String(found.waterMl) : "");
    setMetricNote(found?.note ?? "");
  }

  async function refreshMetricsAndSummary() {
    const res = await apiFetch<{ metrics: BodyMetricItem[]; summary: WellnessSummaryData }>(
      "/api/wellness/metrics?days=30",
    );
    setMetrics(res.metrics);
    setSummary(res.summary);
  }

  async function refreshWorkouts() {
    const list = await apiFetch<WorkoutLogItem[]>("/api/wellness/workouts?limit=80");
    setWorkouts(list);
    await refreshMetricsAndSummary();
  }

  async function refreshExercises() {
    const list = await apiFetch<ExerciseLibraryItem[]>("/api/wellness/exercises");
    setExercises(list);
    await refreshMetricsAndSummary();
  }

  function parseOptionalFloat(raw: string): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }

  function parseOptionalInt(raw: string): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? Math.round(n) : null;
  }

  async function submitMetric(event: React.FormEvent) {
    event.preventDefault();
    setSavingMetric(true);
    try {
      await apiFetch("/api/wellness/metrics", {
        method: "POST",
        ...jsonBody({
          recordedOn,
          weightKg: parseOptionalFloat(weightKg),
          bodyFatPct: parseOptionalFloat(bodyFatPct),
          sleepHours: parseOptionalFloat(sleepHours),
          restingHr: parseOptionalInt(restingHr),
          steps: parseOptionalInt(steps),
          waterMl: parseOptionalInt(waterMl),
          note: metricNote.trim() || null,
        }),
      });
      toast.success(`${recordedOn} 身体数据已保存`);
      await refreshMetricsAndSummary();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存身体数据失败");
    } finally {
      setSavingMetric(false);
    }
  }

  const trendSeries = useMemo(() => {
    const asc = [...metrics].sort((a, b) => a.recordedOn.localeCompare(b.recordedOn));
    const points = asc
      .map((m) => ({
        date: m.recordedOn,
        value: m[trendKey],
      }))
      .filter((p): p is { date: string; value: number } => p.value !== null);

    const recent = points.slice(-14);
    const maxVal = recent.reduce((m, p) => Math.max(m, p.value), 0);
    const minVal = recent.reduce((m, p) => Math.min(m, p.value), maxVal);
    return { points: recent, maxVal, minVal };
  }, [metrics, trendKey]);

  function openNewWorkout() {
    setEditingWorkout(null);
    setWorkoutDate(todayYmd);
    setWorkoutTitle("");
    setWorkoutDuration("45");
    setWorkoutCalories("");
    setWorkoutNote("");
    setDraftExercises([emptyDraftRow()]);
    setWorkoutDialogOpen(true);
  }

  function openNewWorkoutFromExercise(ex: ExerciseLibraryItem) {
    setEditingWorkout(null);
    setWorkoutDate(todayYmd);
    setWorkoutTitle(ex.name);
    setWorkoutDuration("30");
    setWorkoutCalories("");
    setWorkoutNote("");
    setDraftExercises([{ ...emptyDraftRow(), exerciseId: ex.id, name: ex.name }]);
    setWorkoutDialogOpen(true);
  }

  function openEditWorkout(w: WorkoutLogItem) {
    setEditingWorkout(w);
    setWorkoutDate(w.workoutDate);
    setWorkoutTitle(w.title);
    setWorkoutDuration(String(w.durationMin));
    setWorkoutCalories(w.calories !== null ? String(w.calories) : "");
    setWorkoutNote(w.note ?? "");
    setDraftExercises(
      w.exercises.length > 0
        ? w.exercises.map((ex) => ({
            exerciseId: ex.exerciseId ?? "",
            name: ex.name,
            sets: ex.sets !== null && ex.sets !== undefined ? String(ex.sets) : "",
            reps: ex.reps !== null && ex.reps !== undefined ? String(ex.reps) : "",
            weightKg: ex.weightKg !== null && ex.weightKg !== undefined ? String(ex.weightKg) : "",
            durationMin:
              ex.durationMin !== null && ex.durationMin !== undefined ? String(ex.durationMin) : "",
            distanceKm:
              ex.distanceKm !== null && ex.distanceKm !== undefined ? String(ex.distanceKm) : "",
            note: ex.note ?? "",
          }))
        : [emptyDraftRow()],
    );
    setWorkoutDialogOpen(true);
  }

  function updateDraftRow(idx: number, patch: Partial<WorkoutDraftRow>) {
    setDraftExercises((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  }

  async function submitWorkout(event: React.FormEvent) {
    event.preventDefault();
    if (!workoutTitle.trim()) {
      toast.error("请输入训练标题");
      return;
    }
    const dur = Math.max(1, Math.round(Number(workoutDuration) || 30));
    const calories = workoutCalories.trim() ? Math.max(0, Math.round(Number(workoutCalories))) : null;
    const cleanedExercises: WorkoutExerciseEntry[] = draftExercises
      .filter((row) => row.name.trim().length > 0)
      .map((row) => ({
        exerciseId: row.exerciseId || null,
        name: row.name.trim(),
        sets: row.sets.trim() ? Math.round(Number(row.sets)) : null,
        reps: row.reps.trim() ? Math.round(Number(row.reps)) : null,
        weightKg: row.weightKg.trim() ? Number(row.weightKg) : null,
        durationMin: row.durationMin.trim() ? Math.round(Number(row.durationMin)) : null,
        distanceKm: row.distanceKm.trim() ? Number(row.distanceKm) : null,
        note: row.note.trim() || null,
      }));

    setSavingWorkout(true);
    try {
      const payload = {
        workoutDate,
        title: workoutTitle.trim(),
        durationMin: dur,
        calories,
        exercises: cleanedExercises,
        note: workoutNote.trim() || null,
      };
      if (editingWorkout) {
        await apiFetch(`/api/wellness/workouts/${editingWorkout.id}`, {
          method: "PATCH",
          ...jsonBody(payload),
        });
        toast.success("训练日志已更新");
      } else {
        await apiFetch("/api/wellness/workouts", {
          method: "POST",
          ...jsonBody(payload),
        });
        toast.success("已记录训练日志");
      }
      setWorkoutDialogOpen(false);
      await refreshWorkouts();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存训练日志失败");
    } finally {
      setSavingWorkout(false);
    }
  }

  async function confirmDeleteWorkout() {
    if (!deletingWorkout) return;
    setDeleteWorkoutBusy(true);
    try {
      await apiFetch(`/api/wellness/workouts/${deletingWorkout.id}`, { method: "DELETE" });
      setDeletingWorkout(null);
      toast.success("训练日志已删除");
      await refreshWorkouts();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleteWorkoutBusy(false);
    }
  }

  async function seedPresets() {
    setSeedingPresets(true);
    try {
      const res = await apiFetch<{
        inserted: number;
        total: number;
        exercises: ExerciseLibraryItem[];
      }>("/api/wellness/exercises", {
        method: "POST",
        ...jsonBody({ seedPresets: true }),
      });
      setExercises(res.exercises);
      await refreshMetricsAndSummary();
      toast.success(
        res.inserted > 0
          ? `已导入 ${res.inserted} 个预设动作（共 ${res.total} 个）`
          : `预设动作已全部存在（共 ${res.total} 个）`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "导入预设失败");
    } finally {
      setSeedingPresets(false);
    }
  }

  async function submitExercise(event: React.FormEvent) {
    event.preventDefault();
    if (!exName.trim()) {
      toast.error("请输入动作名称");
      return;
    }
    setSavingExercise(true);
    try {
      await apiFetch("/api/wellness/exercises", {
        method: "POST",
        ...jsonBody({
          name: exName.trim(),
          category: exCategory,
          muscleGroup: exMuscle.trim() || null,
          defaultUnit: exUnit,
          note: exNote.trim() || null,
        }),
      });
      toast.success("已添加动作");
      setExerciseDialogOpen(false);
      setExName("");
      setExMuscle("");
      setExNote("");
      await refreshExercises();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加动作失败");
    } finally {
      setSavingExercise(false);
    }
  }

  async function confirmDeleteExercise() {
    if (!deletingExercise) return;
    setDeleteExerciseBusy(true);
    try {
      await apiFetch(`/api/wellness/exercises/${deletingExercise.id}`, { method: "DELETE" });
      setDeletingExercise(null);
      toast.success("动作已删除");
      await refreshExercises();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleteExerciseBusy(false);
    }
  }

  const filteredExercises = useMemo(() => {
    if (exerciseCatFilter === "全部") return exercises;
    return exercises.filter((e) => e.category === exerciseCatFilter);
  }, [exerciseCatFilter, exercises]);

  return (
    <div className="fade-up space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="display text-3xl leading-[1.1] sm:text-[2.5rem]">健康账户</h1>
          <p className="mt-2 text-sm text-muted">
            记录每日体重、睡眠、步数与身体指标趋势，维护个人运动动作库并记录训练日志。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={openNewWorkout}>
            <Plus className="size-4" />
            记录训练
          </Button>
        </div>
      </header>

      {/* KPI Strip */}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card rounded-2xl p-4">
          <p className="text-xs font-medium text-muted">最新体重</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-ink">
            {summary.latestWeightKg !== null ? `${summary.latestWeightKg.toFixed(1)} kg` : "—"}
          </p>
          <p className="mt-1 text-xs text-muted tabular-nums">
            {summary.weightDeltaKg !== null
              ? `较上次 ${summary.weightDeltaKg > 0 ? "+" : ""}${summary.weightDeltaKg.toFixed(1)} kg`
              : "等待更多记录"}
            {summary.latestBodyFatPct !== null ? ` · 体脂 ${summary.latestBodyFatPct}%` : ""}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-muted">近 7 天平均睡眠</p>
            <Moon className="size-4 text-muted/70" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-ink">
            {summary.avgSleep7d !== null ? `${summary.avgSleep7d.toFixed(1)} h` : "—"}
          </p>
          <p className="mt-1 text-xs text-muted tabular-nums">
            今日饮水{" "}
            {summary.todayMetric?.waterMl !== null && summary.todayMetric?.waterMl !== undefined
              ? `${summary.todayMetric.waterMl} ml`
              : "未记录"}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-muted">近 7 天日均步数</p>
            <Activity className="size-4 text-muted/70" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-ink">
            {summary.avgSteps7d !== null ? summary.avgSteps7d.toLocaleString("zh-CN") : "—"}
          </p>
          <p className="mt-1 text-xs text-muted tabular-nums">
            今日静息心率{" "}
            {summary.todayMetric?.restingHr !== null && summary.todayMetric?.restingHr !== undefined
              ? `${summary.todayMetric.restingHr} bpm`
              : "未记录"}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-muted">本月训练汇总</p>
            <Dumbbell className="size-4 text-muted/70" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--accent)]">
            {summary.workoutsThisMonth} 次
          </p>
          <p className="mt-1 text-xs text-muted tabular-nums">
            {summary.workoutMinutesThisMonth} 分钟 · {summary.workoutCaloriesThisMonth} kcal · 动作库{" "}
            {summary.exerciseCount} 个
          </p>
        </div>
      </section>

      <Tabs
        variant="underline"
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "metrics" | "workouts" | "exercises")}
      >
        <TabsList>
          <TabsTrigger value="metrics">身体数据</TabsTrigger>
          <TabsTrigger value="workouts">训练日志 ({workouts.length})</TabsTrigger>
          <TabsTrigger value="exercises">动作库 ({exercises.length})</TabsTrigger>
        </TabsList>

        {/* Tab 1: Body Metrics */}
        <TabsContent value="metrics" className="mt-5 space-y-6">
          <div className="grid gap-5 lg:grid-cols-12">
            <form
              onSubmit={submitMetric}
              className="surface-card space-y-4 rounded-2xl p-5 lg:col-span-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-ink">每日指标打卡</h2>
                <span className="text-xs text-muted">同日自动合并覆盖</span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="metric-date">记录日期</Label>
                  <Input
                    id="metric-date"
                    type="date"
                    value={recordedOn}
                    onChange={(e) => loadDateIntoForm(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="metric-weight">体重 (kg)</Label>
                  <Input
                    id="metric-weight"
                    type="number"
                    step="0.1"
                    min="20"
                    max="300"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    placeholder="例如：68.5"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="metric-fat">体脂率 (%)</Label>
                  <Input
                    id="metric-fat"
                    type="number"
                    step="0.1"
                    min="2"
                    max="70"
                    value={bodyFatPct}
                    onChange={(e) => setBodyFatPct(e.target.value)}
                    placeholder="例如：18.2"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="metric-sleep">睡眠时长 (h)</Label>
                  <Input
                    id="metric-sleep"
                    type="number"
                    step="0.5"
                    min="0"
                    max="24"
                    value={sleepHours}
                    onChange={(e) => setSleepHours(e.target.value)}
                    placeholder="例如：7.5"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="metric-hr">静息心率 (bpm)</Label>
                  <Input
                    id="metric-hr"
                    type="number"
                    min="25"
                    max="220"
                    value={restingHr}
                    onChange={(e) => setRestingHr(e.target.value)}
                    placeholder="例如：60"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="metric-steps">步数</Label>
                  <Input
                    id="metric-steps"
                    type="number"
                    min="0"
                    max="200000"
                    value={steps}
                    onChange={(e) => setSteps(e.target.value)}
                    placeholder="例如：8500"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="metric-water">饮水 (ml)</Label>
                  <Input
                    id="metric-water"
                    type="number"
                    min="0"
                    max="20000"
                    value={waterMl}
                    onChange={(e) => setWaterMl(e.target.value)}
                    placeholder="例如：2000"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="metric-note">状态备注</Label>
                  <Input
                    id="metric-note"
                    value={metricNote}
                    onChange={(e) => setMetricNote(e.target.value)}
                    placeholder="精力感受、饮食睡眠小结…"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button type="submit" loading={savingMetric}>
                  {savingMetric ? "保存中…" : "保存当日指标"}
                </Button>
              </div>
            </form>

            {/* Trend & Recent History */}
            <div className="space-y-5 lg:col-span-7">
              <div className="surface-card rounded-2xl p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-ink">近 14 次指标趋势</h2>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { key: "weightKg", label: "体重" },
                        { key: "sleepHours", label: "睡眠" },
                        { key: "steps", label: "步数" },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setTrendKey(item.key)}
                        className={cn(
                          "h-7 rounded-lg border px-2.5 text-xs transition-colors",
                          trendKey === item.key
                            ? "border-[var(--accent)] bg-[var(--primitive-accent-surface)] font-medium text-[var(--accent)]"
                            : "border-line bg-surface text-muted hover:text-ink",
                        )}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {trendSeries.points.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted">
                    暂无该项指标历史数据，在左侧录入后即可看到趋势。
                  </p>
                ) : (
                  <div className="flex h-44 items-end gap-2 pt-4">
                    {trendSeries.points.map((pt) => {
                      const span = Math.max(0.01, trendSeries.maxVal - trendSeries.minVal);
                      const heightPct =
                        trendKey === "weightKg"
                          ? 28 + Math.round(((pt.value - trendSeries.minVal) / span) * 68)
                          : Math.max(
                              12,
                              Math.round((pt.value / Math.max(1, trendSeries.maxVal)) * 96),
                            );
                      return (
                        <button
                          key={pt.date}
                          type="button"
                          onClick={() => loadDateIntoForm(pt.date)}
                          title={`${pt.date}: ${pt.value}`}
                          className="group flex flex-1 flex-col items-center gap-1.5"
                        >
                          <span className="font-mono text-[10px] tabular-nums text-muted group-hover:text-ink">
                            {trendKey === "steps"
                              ? pt.value >= 1000
                                ? `${(pt.value / 1000).toFixed(1)}k`
                                : pt.value
                              : pt.value}
                          </span>
                          <div className="flex h-28 w-full items-end">
                            <div
                              className="w-full rounded-t-md bg-[var(--accent)]/80 transition-all group-hover:bg-[var(--accent)]"
                              style={{ height: `${heightPct}%` }}
                            />
                          </div>
                          <span className="font-mono text-[10px] tabular-nums text-muted">
                            {pt.date.slice(5)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="surface-card rounded-2xl p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-base font-semibold text-ink">近 30 天记录明细</h2>
                  <span className="text-xs text-muted">点击任意行可回填编辑</span>
                </div>
                {metrics.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted">还没有任何身体指标记录。</p>
                ) : (
                  <div className="divide-y divide-line/60">
                    {metrics.slice(0, 15).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => loadDateIntoForm(m.recordedOn)}
                        className={cn(
                          "flex w-full flex-wrap items-center justify-between gap-2 px-2 py-2.5 text-left text-xs transition-colors hover:bg-surface-2/60",
                          recordedOn === m.recordedOn && "rounded-lg bg-surface-2/70",
                        )}
                      >
                        <span className="font-mono font-medium tabular-nums text-ink">
                          {m.recordedOn}
                        </span>
                        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-muted">
                          <span>{m.weightKg !== null ? `${m.weightKg} kg` : "—"}</span>
                          <span>{m.bodyFatPct !== null ? `${m.bodyFatPct}%` : ""}</span>
                          <span>{m.sleepHours !== null ? `${m.sleepHours}h 睡` : ""}</span>
                          <span>{m.steps !== null ? `${m.steps} 步` : ""}</span>
                          <span>{m.restingHr !== null ? `${m.restingHr} bpm` : ""}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </TabsContent>

        {/* Tab 2: Workout Logs */}
        <TabsContent value="workouts" className="mt-5 space-y-4">
          {workouts.length === 0 ? (
            <EmptyState
              icon={<HeartPulse className="size-8" />}
              title="还没有训练日志"
              description="记录力量、跑步或有氧训练，搭配动作库里的项目，积累你的运动轨迹。"
              action={
                <Button type="button" onClick={openNewWorkout}>
                  <Plus className="size-4" />
                  记录第一次训练
                </Button>
              }
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {workouts.map((w) => (
                <article
                  key={w.id}
                  onContextMenu={(e) => {
                    openContextMenu(e, {
                      title: w.title,
                      subtitle: `${w.workoutDate} · ${w.durationMin} 分钟`,
                      items: [
                        {
                          type: "item",
                          label: "编辑记录",
                          icon: <Edit3 />,
                          onSelect: () => openEditWorkout(w),
                        },
                        { type: "separator" },
                        {
                          type: "item",
                          label: "删除记录",
                          icon: <Trash2 />,
                          danger: true,
                          onSelect: () => setDeletingWorkout(w),
                        },
                      ],
                    });
                  }}
                  className="surface-card flex flex-col justify-between rounded-2xl p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs tabular-nums text-muted">{w.workoutDate}</p>
                        <h3 className="mt-1 text-base font-semibold text-ink">{w.title}</h3>
                      </div>
                      <div className="shrink-0 text-right font-mono text-xs tabular-nums text-muted">
                        <p className="font-medium text-ink">{w.durationMin} 分钟</p>
                        {w.calories !== null ? <p>{w.calories} kcal</p> : null}
                      </div>
                    </div>

                    {w.exercises.length > 0 ? (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {w.exercises.map((ex, idx) => (
                          <span
                            key={`${ex.name}-${idx}`}
                            className="inline-flex items-center rounded-md border border-line bg-surface px-2 py-0.5 text-xs text-ink"
                          >
                            {formatExerciseSummary(ex)}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    {w.note ? <p className="mt-3 text-xs text-muted">{w.note}</p> : null}
                  </div>

                  <div className="mt-4 flex justify-end gap-1.5 border-t border-line/70 pt-3">
                    <Button type="button" size="sm" variant="ghost" onClick={() => openEditWorkout(w)}>
                      <Edit3 className="size-3.5" />
                      编辑
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-[var(--apple-red)] hover:text-[var(--apple-red)]"
                      onClick={() => setDeletingWorkout(w)}
                      aria-label={`删除 ${w.title}`}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Tab 3: Exercise Library */}
        <TabsContent value="exercises" className="mt-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["全部", ...EXERCISE_CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setExerciseCatFilter(cat)}
                  className={cn(
                    "h-8 rounded-lg border px-2.5 text-xs transition-colors",
                    exerciseCatFilter === cat
                      ? "border-[var(--accent)] bg-[var(--primitive-accent-surface)] font-medium text-[var(--accent)]"
                      : "border-line bg-surface text-muted hover:text-ink",
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={seedingPresets}
                onClick={() => void seedPresets()}
              >
                <Sparkles className="size-3.5" />
                一键导入预设动作
              </Button>
              <Button type="button" size="sm" onClick={() => setExerciseDialogOpen(true)}>
                <Plus className="size-3.5" />
                新增动作
              </Button>
            </div>
          </div>

          {filteredExercises.length === 0 ? (
            <EmptyState
              icon={<Dumbbell className="size-8" />}
              title={exercises.length === 0 ? "动作库还是空的" : "该分类下暂无动作"}
              description="点击「一键导入预设动作」快速生成 12 个常用力量与有氧动作，或手动新增自定义动作。"
              action={
                exercises.length === 0 ? (
                  <Button type="button" onClick={() => void seedPresets()} loading={seedingPresets}>
                    <Sparkles className="size-4" />
                    一键导入预设动作
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredExercises.map((ex) => (
                <article
                  key={ex.id}
                  onContextMenu={(e) => {
                    openContextMenu(e, {
                      title: ex.name,
                      subtitle: `${ex.category} · 默认单位 ${ex.defaultUnit}`,
                      items: [
                        {
                          type: "item",
                          label: "用此动作记一次训练",
                          icon: <Plus />,
                          onSelect: () => openNewWorkoutFromExercise(ex),
                        },
                        { type: "separator" },
                        {
                          type: "item",
                          label: "删除动作",
                          icon: <Trash2 />,
                          danger: true,
                          onSelect: () => setDeletingExercise(ex),
                        },
                      ],
                    });
                  }}
                  className="surface-card flex flex-col justify-between rounded-2xl p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-flex rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11px] text-muted">
                          {ex.category} · 默认单位 {ex.defaultUnit}
                        </span>
                        <h3 className="mt-2 text-base font-semibold text-ink">{ex.name}</h3>
                        {ex.muscleGroup ? (
                          <p className="mt-0.5 text-xs text-muted">部位：{ex.muscleGroup}</p>
                        ) : null}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-[var(--apple-red)] hover:text-[var(--apple-red)]"
                        onClick={() => setDeletingExercise(ex)}
                        aria-label={`删除 ${ex.name}`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                    {ex.note ? <p className="mt-2 text-xs text-muted">{ex.note}</p> : null}
                  </div>
                </article>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Workout Create / Edit Dialog */}
      <Dialog open={workoutDialogOpen} onOpenChange={setWorkoutDialogOpen}>
        <DialogContent
          title={editingWorkout ? "编辑训练日志" : "记录训练日志"}
          description="可添加多条具体训练动作，方便后续回顾负荷与进步。"
          className="max-w-2xl"
        >
          <form onSubmit={submitWorkout} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="workout-date">训练日期</Label>
                <Input
                  id="workout-date"
                  type="date"
                  value={workoutDate}
                  onChange={(e) => setWorkoutDate(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="workout-title">训练标题</Label>
                <Input
                  id="workout-title"
                  value={workoutTitle}
                  onChange={(e) => setWorkoutTitle(e.target.value)}
                  placeholder="例如：胸肩推力日 / 晚间慢跑 5km"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="workout-duration">总时长（分钟）</Label>
                <Input
                  id="workout-duration"
                  type="number"
                  min="1"
                  max="1440"
                  value={workoutDuration}
                  onChange={(e) => setWorkoutDuration(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="workout-calories">消耗热量（kcal，可选）</Label>
                <Input
                  id="workout-calories"
                  type="number"
                  min="0"
                  max="10000"
                  value={workoutCalories}
                  onChange={(e) => setWorkoutCalories(e.target.value)}
                  placeholder="例如：320"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="workout-note">训练总结（可选）</Label>
                <Input
                  id="workout-note"
                  value={workoutNote}
                  onChange={(e) => setWorkoutNote(e.target.value)}
                  placeholder="RPE / 状态备注"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>训练动作明细</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setDraftExercises((prev) => [...prev, emptyDraftRow()])}
                >
                  <Plus className="size-3.5" />
                  增加动作行
                </Button>
              </div>

              <div className="space-y-2">
                {draftExercises.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid gap-2 rounded-xl border border-line bg-surface p-2.5 sm:grid-cols-12"
                  >
                    {exercises.length > 0 ? (
                      <div className="sm:col-span-3">
                        <Select
                          size="sm"
                          value={row.exerciseId}
                          placeholder="从动作库选择"
                          options={exercises.map((ex) => ({ value: ex.id, label: ex.name }))}
                          onChange={(id, opt) =>
                            updateDraftRow(idx, { exerciseId: id, name: opt.label })
                          }
                        />
                      </div>
                    ) : null}
                    <div className={exercises.length > 0 ? "sm:col-span-3" : "sm:col-span-4"}>
                      <Input
                        value={row.name}
                        onChange={(e) => updateDraftRow(idx, { name: e.target.value })}
                        placeholder="动作名 *"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        type="number"
                        min="1"
                        value={row.sets}
                        onChange={(e) => updateDraftRow(idx, { sets: e.target.value })}
                        placeholder="组数"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        type="number"
                        min="1"
                        value={row.reps}
                        onChange={(e) => updateDraftRow(idx, { reps: e.target.value })}
                        placeholder="次数"
                      />
                    </div>
                    <div className="flex items-center gap-1 sm:col-span-2">
                      <Input
                        type="number"
                        step="0.5"
                        min="0"
                        value={row.weightKg}
                        onChange={(e) => updateDraftRow(idx, { weightKg: e.target.value })}
                        placeholder="kg"
                      />
                      {draftExercises.length > 1 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setDraftExercises((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-[var(--apple-red)]"
                          aria-label="移除动作行"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setWorkoutDialogOpen(false)}>
                取消
              </Button>
              <Button type="submit" loading={savingWorkout}>
                {savingWorkout ? "保存中…" : editingWorkout ? "保存修改" : "记录训练"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Exercise Dialog */}
      <Dialog open={exerciseDialogOpen} onOpenChange={setExerciseDialogOpen}>
        <DialogContent title="新增运动动作" className="max-w-md">
          <form onSubmit={submitExercise} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ex-name">动作名称</Label>
              <Input
                id="ex-name"
                value={exName}
                onChange={(e) => setExName(e.target.value)}
                placeholder="例如：保加利亚分腿蹲"
                required
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>分类</Label>
                <Select
                  value={exCategory}
                  onValueChange={(v) => setExCategory(v)}
                  options={EXERCISE_CATEGORIES.map((c) => ({ value: c, label: c }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>默认单位</Label>
                <Select
                  value={exUnit}
                  onValueChange={(v) => setExUnit(v)}
                  options={EXERCISE_UNITS.map((u) => ({ value: u, label: u }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ex-muscle">目标肌群（可选）</Label>
              <Input
                id="ex-muscle"
                value={exMuscle}
                onChange={(e) => setExMuscle(e.target.value)}
                placeholder="例如：股四头肌 / 臀大肌"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ex-note">动作要领（可选）</Label>
              <Input
                id="ex-note"
                value={exNote}
                onChange={(e) => setExNote(e.target.value)}
                placeholder="呼吸节奏、发力提示"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setExerciseDialogOpen(false)}>
                取消
              </Button>
              <Button type="submit" loading={savingExercise}>
                {savingExercise ? "保存中…" : "添加动作"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingWorkout)}
        onOpenChange={(open) => !open && setDeletingWorkout(null)}
        title="确认删除训练日志？"
        description={deletingWorkout ? `将删除「${deletingWorkout.title}」(${deletingWorkout.workoutDate})。` : undefined}
        confirmLabel="删除"
        loading={deleteWorkoutBusy}
        onConfirm={() => void confirmDeleteWorkout()}
      />

      <ConfirmDialog
        open={Boolean(deletingExercise)}
        onOpenChange={(open) => !open && setDeletingExercise(null)}
        title="确认删除动作？"
        description={deletingExercise ? `将从动作库移除「${deletingExercise.name}」（不影响已有训练日志中的历史名称）。` : undefined}
        confirmLabel="删除"
        loading={deleteExerciseBusy}
        onConfirm={() => void confirmDeleteExercise()}
      />
    </div>
  );
}
