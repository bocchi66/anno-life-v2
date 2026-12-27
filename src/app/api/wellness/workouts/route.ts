import { handleRouteError, ok, readJson } from "@/lib/api";
import { workoutLogCreateSchema } from "@/lib/validation";
import { createWorkoutLog, listWorkoutLogs } from "@/lib/wellness";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const limitRaw = Number(url.searchParams.get("limit") ?? "50");
    const limit = Number.isFinite(limitRaw)
      ? Math.max(1, Math.min(200, Math.floor(limitRaw)))
      : 50;
    const workouts = await listWorkoutLogs(limit);
    return ok(workouts, { total: workouts.length });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    const data = workoutLogCreateSchema.parse(raw);
    const created = await createWorkoutLog(data);
    return ok(created, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
