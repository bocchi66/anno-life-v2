import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { getGoalWithDetails, recalculateGoalProgress } from "@/lib/goals";
import { isUuid, keyResultUpdateSchema } from "@/lib/validation";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; krId: string }> },
) {
  try {
    const { id: goalId, krId } = await context.params;
    if (!isUuid(goalId) || !isUuid(krId)) return fail("NOT_FOUND", "关键结果不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = keyResultUpdateSchema.parse(raw);
    const db = await getDb();

    const [updated] = await db
      .update(schema.keyResults)
      .set({
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.startValue !== undefined ? { startValue: String(data.startValue) } : {}),
        ...(data.currentValue !== undefined ? { currentValue: String(data.currentValue) } : {}),
        ...(data.targetValue !== undefined ? { targetValue: String(data.targetValue) } : {}),
        ...(data.unit !== undefined ? { unit: data.unit } : {}),
        ...(data.weight !== undefined ? { weight: data.weight } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(schema.keyResults.id, krId), eq(schema.keyResults.goalId, goalId)))
      .returning();

    if (!updated) return fail("NOT_FOUND", "关键结果不存在", 404);

    await recalculateGoalProgress(goalId, db);
    const hydratedGoal = await getGoalWithDetails(goalId, db);

    return ok({ keyResult: updated, goal: hydratedGoal });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; krId: string }> },
) {
  try {
    const { id: goalId, krId } = await context.params;
    if (!isUuid(goalId) || !isUuid(krId)) return fail("NOT_FOUND", "关键结果不存在", 404);
    const db = await getDb();

    const [deleted] = await db
      .delete(schema.keyResults)
      .where(and(eq(schema.keyResults.id, krId), eq(schema.keyResults.goalId, goalId)))
      .returning({ id: schema.keyResults.id });

    if (!deleted) return fail("NOT_FOUND", "关键结果不存在", 404);

    await recalculateGoalProgress(goalId, db);
    const hydratedGoal = await getGoalWithDetails(goalId, db);

    return ok({ deleted: true, goal: hydratedGoal });
  } catch (error) {
    return handleRouteError(error);
  }
}
