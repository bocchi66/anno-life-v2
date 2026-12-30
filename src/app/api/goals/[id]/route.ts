import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { getGoalWithDetails } from "@/lib/goals";
import { goalUpdateSchema, isUuid } from "@/lib/validation";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "目标不存在", 404);
    const goal = await getGoalWithDetails(id);
    if (!goal) return fail("NOT_FOUND", "目标不存在", 404);
    return ok(goal);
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
    if (!isUuid(id)) return fail("NOT_FOUND", "目标不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = goalUpdateSchema.parse(raw);
    const db = await getDb();

    const [existing] = await db
      .select()
      .from(schema.goals)
      .where(eq(schema.goals.id, id))
      .limit(1);
    if (!existing) return fail("NOT_FOUND", "目标不存在", 404);

    const nextIsLongTerm =
      data.isLongTerm !== undefined
        ? data.isLongTerm
        : data.targetDate
          ? false
          : existing.isLongTerm;
    const startDate = data.startDate !== undefined ? data.startDate : existing.startDate;
    const targetDate = nextIsLongTerm
      ? null
      : data.targetDate !== undefined
        ? data.targetDate
        : existing.targetDate;
    if (!nextIsLongTerm && startDate && targetDate && String(startDate) > String(targetDate)) {
      return fail("VALIDATION_ERROR", "目标截止日期不能早于开始日期", 422);
    }

    const nextStatus = data.status ?? existing.status;
    let completedAtPatch: Date | null | undefined;
    if (existing.status !== "completed" && nextStatus === "completed") {
      completedAtPatch = new Date();
    } else if (existing.status === "completed" && data.status && data.status !== "completed") {
      completedAtPatch = null;
    }

    await db
      .update(schema.goals)
      .set({
        ...(data.areaId !== undefined ? { areaId: data.areaId } : {}),
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.timeframe !== undefined ? { timeframe: data.timeframe } : {}),
        ...(data.startDate !== undefined ? { startDate: data.startDate } : {}),
        ...(nextIsLongTerm
          ? { targetDate: null }
          : data.targetDate !== undefined
            ? { targetDate: data.targetDate }
            : {}),
        isLongTerm: nextIsLongTerm,
        ...(data.progress !== undefined ? { progress: data.progress } : {}),
        ...(completedAtPatch !== undefined ? { completedAt: completedAtPatch } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.goals.id, id));

    const hydrated = await getGoalWithDetails(id, db);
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
    if (!isUuid(id)) return fail("NOT_FOUND", "目标不存在", 404);
    const db = await getDb();
    const [deleted] = await db
      .delete(schema.goals)
      .where(eq(schema.goals.id, id))
      .returning({ id: schema.goals.id });
    if (!deleted) return fail("NOT_FOUND", "目标不存在", 404);
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
