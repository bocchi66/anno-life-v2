import { handleRouteError, ok, readJson } from "@/lib/api";
import { todayISO } from "@/lib/utils";
import { bodyMetricUpsertSchema } from "@/lib/validation";
import {
  computeWellnessSummary,
  listBodyMetrics,
  listExercises,
  listWorkoutLogs,
  upsertBodyMetric,
} from "@/lib/wellness";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const daysRaw = Number(url.searchParams.get("days") ?? "30");
    const days = Number.isFinite(daysRaw) ? Math.max(7, Math.min(365, Math.floor(daysRaw))) : 30;
    const todayYmd = todayISO();

    const [metrics, exercises, workouts] = await Promise.all([
      listBodyMetrics(days, todayYmd),
      listExercises(),
      listWorkoutLogs(80),
    ]);
    const summary = computeWellnessSummary(metrics, workouts, exercises.length, todayYmd);
    return ok({ metrics, summary }, { total: metrics.length });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    const data = bodyMetricUpsertSchema.parse(raw);
    const metric = await upsertBodyMetric(data);
    return ok(metric);
  } catch (error) {
    return handleRouteError(error);
  }
}
