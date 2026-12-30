import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { getProjectDetail } from "@/lib/goals";
import { isUuid, projectUpdateSchema } from "@/lib/validation";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "项目不存在", 404);
    const project = await getProjectDetail(id);
    if (!project) return fail("NOT_FOUND", "项目不存在", 404);
    return ok(project);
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
    if (!isUuid(id)) return fail("NOT_FOUND", "项目不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = projectUpdateSchema.parse(raw);
    const db = await getDb();

    const [existing] = await db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, id))
      .limit(1);
    if (!existing) return fail("NOT_FOUND", "项目不存在", 404);

    const nextIsLongTerm =
      data.isLongTerm !== undefined
        ? data.isLongTerm
        : data.dueDate
          ? false
          : existing.isLongTerm;
    const startDate = data.startDate !== undefined ? data.startDate : existing.startDate;
    const dueDate = nextIsLongTerm
      ? null
      : data.dueDate !== undefined
        ? data.dueDate
        : existing.dueDate;
    if (!nextIsLongTerm && startDate && dueDate && String(startDate) > String(dueDate)) {
      return fail("VALIDATION_ERROR", "项目截止日期不能早于开始日期", 422);
    }

    const nextStatus = data.status ?? existing.status;
    let completedAtPatch: Date | null | undefined;
    if (existing.status !== "completed" && nextStatus === "completed") {
      completedAtPatch = new Date();
    } else if (existing.status === "completed" && data.status && data.status !== "completed") {
      completedAtPatch = null;
    }

    await db
      .update(schema.projects)
      .set({
        ...(data.areaId !== undefined ? { areaId: data.areaId } : {}),
        ...(data.goalId !== undefined ? { goalId: data.goalId } : {}),
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.color !== undefined ? { color: data.color } : {}),
        ...(data.startDate !== undefined ? { startDate: data.startDate } : {}),
        ...(nextIsLongTerm
          ? { dueDate: null }
          : data.dueDate !== undefined
            ? { dueDate: data.dueDate }
            : {}),
        isLongTerm: nextIsLongTerm,
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
        ...(completedAtPatch !== undefined ? { completedAt: completedAtPatch } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.projects.id, id));

    const detail = await getProjectDetail(id, db);
    return ok(detail);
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
    if (!isUuid(id)) return fail("NOT_FOUND", "项目不存在", 404);
    const db = await getDb();
    const [deleted] = await db
      .delete(schema.projects)
      .where(eq(schema.projects.id, id))
      .returning({ id: schema.projects.id });
    if (!deleted) return fail("NOT_FOUND", "项目不存在", 404);
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
