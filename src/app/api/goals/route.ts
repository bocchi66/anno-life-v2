import { getDb, schema } from "@/db";
import type { GoalStatus } from "@/db/schema";
import { handleRouteError, ok, readJson } from "@/lib/api";
import { getGoalWithDetails, listGoalsWithDetails } from "@/lib/goals";
import { goalCreateSchema, goalStatusSchema, isUuid } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const areaIdRaw = url.searchParams.get("areaId");
    const statusRaw = url.searchParams.get("status");
    const timeframe = url.searchParams.get("timeframe") || undefined;

    const areaId = areaIdRaw && isUuid(areaIdRaw) ? areaIdRaw : undefined;
    const status = goalStatusSchema.safeParse(statusRaw).success
      ? (statusRaw as GoalStatus)
      : undefined;

    const rows = await listGoalsWithDetails({ areaId, status, timeframe });
    return ok(rows, { total: rows.length });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    const data = goalCreateSchema.parse(raw);
    const db = await getDb();

    const [created] = await db
      .insert(schema.goals)
      .values({
        areaId: data.areaId ?? null,
        title: data.title,
        description: data.description ?? null,
        status: data.status,
        timeframe: data.timeframe ?? null,
        startDate: data.startDate ?? null,
        targetDate: data.isLongTerm ? null : (data.targetDate ?? null),
        isLongTerm: data.isLongTerm,
        progress: data.status === "completed" ? 100 : data.progress,
        completedAt: data.status === "completed" ? new Date() : null,
      })
      .returning();

    const hydrated = await getGoalWithDetails(created.id, db);
    return ok(hydrated, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
