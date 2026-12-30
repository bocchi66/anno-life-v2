import { getDb, schema } from "@/db";
import type { ProjectStatus } from "@/db/schema";
import { handleRouteError, ok, readJson } from "@/lib/api";
import { getProjectDetail, listProjectsWithStats } from "@/lib/goals";
import { isUuid, projectCreateSchema, projectStatusSchema } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const areaIdRaw = url.searchParams.get("areaId");
    const goalIdRaw = url.searchParams.get("goalId");
    const statusRaw = url.searchParams.get("status");

    const areaId = areaIdRaw && isUuid(areaIdRaw) ? areaIdRaw : undefined;
    const goalId = goalIdRaw && isUuid(goalIdRaw) ? goalIdRaw : undefined;
    const status = projectStatusSchema.safeParse(statusRaw).success
      ? (statusRaw as ProjectStatus)
      : undefined;

    const rows = await listProjectsWithStats({ areaId, goalId, status });
    return ok(rows, { total: rows.length });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    const data = projectCreateSchema.parse(raw);
    const db = await getDb();

    const [created] = await db
      .insert(schema.projects)
      .values({
        areaId: data.areaId ?? null,
        goalId: data.goalId ?? null,
        title: data.title,
        description: data.description ?? null,
        status: data.status,
        color: data.color,
        startDate: data.startDate ?? null,
        dueDate: data.isLongTerm ? null : (data.dueDate ?? null),
        isLongTerm: data.isLongTerm,
        completedAt: data.status === "completed" ? new Date() : null,
        sortOrder: data.sortOrder,
      })
      .returning();

    const detail = await getProjectDetail(created.id, db);
    return ok(detail, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
