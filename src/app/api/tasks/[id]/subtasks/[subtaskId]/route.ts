import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { isUuid, subtaskUpdateSchema } from "@/lib/validation";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; subtaskId: string }> },
) {
  try {
    const { id, subtaskId } = await context.params;
    if (!isUuid(id) || !isUuid(subtaskId)) return fail("NOT_FOUND", "子任务不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = subtaskUpdateSchema.parse(raw);

    const db = await getDb();
    const [updated] = await db
      .update(schema.taskSubtasks)
      .set({
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.completed !== undefined ? { completed: data.completed } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
      })
      .where(and(eq(schema.taskSubtasks.id, subtaskId), eq(schema.taskSubtasks.taskId, id)))
      .returning();

    if (!updated) return fail("NOT_FOUND", "子任务不存在", 404);
    return ok(updated);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; subtaskId: string }> },
) {
  try {
    const { id, subtaskId } = await context.params;
    if (!isUuid(id) || !isUuid(subtaskId)) return fail("NOT_FOUND", "子任务不存在", 404);

    const db = await getDb();
    const [deleted] = await db
      .delete(schema.taskSubtasks)
      .where(and(eq(schema.taskSubtasks.id, subtaskId), eq(schema.taskSubtasks.taskId, id)))
      .returning({ id: schema.taskSubtasks.id });

    if (!deleted) return fail("NOT_FOUND", "子任务不存在", 404);
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
