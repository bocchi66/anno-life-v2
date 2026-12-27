import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { getGoalWithDetails, recalculateGoalProgress } from "@/lib/goals";
import { isUuid, keyResultCreateSchema } from "@/lib/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id: goalId } = await context.params;
    if (!isUuid(goalId)) return fail("NOT_FOUND", "目标不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = keyResultCreateSchema.parse(raw);
    const db = await getDb();

    const [goal] = await db
      .select({ id: schema.goals.id })
      .from(schema.goals)
      .where(eq(schema.goals.id, goalId))
      .limit(1);
    if (!goal) return fail("NOT_FOUND", "目标不存在", 404);

    const [created] = await db
      .insert(schema.keyResults)
      .values({
        goalId,
        title: data.title,
        startValue: String(data.startValue),
        currentValue: String(data.currentValue),
        targetValue: String(data.targetValue),
        unit: data.unit,
        weight: data.weight,
        sortOrder: data.sortOrder,
      })
      .returning();

    await recalculateGoalProgress(goalId, db);
    const hydratedGoal = await getGoalWithDetails(goalId, db);

    return ok({ keyResult: created, goal: hydratedGoal }, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
