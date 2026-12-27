import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { invalidateTaskCountsCache } from "@/lib/perf-cache";
import { getTaskWithSubtasks, updateTaskAndHandleRecurrence } from "@/lib/tasks";
import { isUuid, taskUpdateSchema } from "@/lib/validation";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "任务不存在", 404);
    const task = await getTaskWithSubtasks(id);
    if (!task) return fail("NOT_FOUND", "任务不存在", 404);
    return ok(task);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "任务不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = taskUpdateSchema.parse(raw);

    const result = await updateTaskAndHandleRecurrence(id, data);
    if (!result) return fail("NOT_FOUND", "任务不存在", 404);
    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "任务不存在", 404);
    const db = await getDb();
    const [deleted] = await db
      .delete(schema.tasks)
      .where(eq(schema.tasks.id, id))
      .returning({ id: schema.tasks.id });
    if (!deleted) return fail("NOT_FOUND", "任务不存在", 404);
    invalidateTaskCountsCache(db);
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
