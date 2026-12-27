import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { getHabitWithProgress } from "@/lib/habits";
import { habitUpdateSchema, isUuid } from "@/lib/validation";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "习惯不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = habitUpdateSchema.parse(raw);
    const db = await getDb();

    const [updated] = await db
      .update(schema.habits)
      .set({
        ...(data.areaId !== undefined ? { areaId: data.areaId } : {}),
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.frequencyType !== undefined ? { frequencyType: data.frequencyType } : {}),
        ...(data.targetPerPeriod !== undefined ? { targetPerPeriod: data.targetPerPeriod } : {}),
        ...(data.targetDays !== undefined ? { targetDays: data.targetDays } : {}),
        ...(data.unit !== undefined ? { unit: data.unit } : {}),
        ...(data.color !== undefined ? { color: data.color } : {}),
        ...(data.icon !== undefined ? { icon: data.icon } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
        ...(data.archived !== undefined ? { archived: data.archived } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.habits.id, id))
      .returning();

    if (!updated) return fail("NOT_FOUND", "习惯不存在", 404);
    const hydrated = await getHabitWithProgress(id, undefined, db);
    return ok(hydrated);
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
    if (!isUuid(id)) return fail("NOT_FOUND", "习惯不存在", 404);
    const db = await getDb();
    const [deleted] = await db
      .delete(schema.habits)
      .where(eq(schema.habits.id, id))
      .returning({ id: schema.habits.id });
    if (!deleted) return fail("NOT_FOUND", "习惯不存在", 404);
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
