import { count, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { isUuid, subtaskCreateSchema } from "@/lib/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "任务不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = subtaskCreateSchema.parse(raw);

    const db = await getDb();
    const [task] = await db
      .select({ id: schema.tasks.id })
      .from(schema.tasks)
      .where(eq(schema.tasks.id, id))
      .limit(1);
    if (!task) return fail("NOT_FOUND", "任务不存在", 404);

    let sortOrder = data.sortOrder;
    if (sortOrder === undefined) {
      const [{ value }] = await db
        .select({ value: count() })
        .from(schema.taskSubtasks)
        .where(eq(schema.taskSubtasks.taskId, id));
      sortOrder = value;
    }

    const [created] = await db
      .insert(schema.taskSubtasks)
      .values({
        taskId: id,
        title: data.title,
        completed: data.completed,
        sortOrder,
      })
      .returning();

    return ok(created, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
