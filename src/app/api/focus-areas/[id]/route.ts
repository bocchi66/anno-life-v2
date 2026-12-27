import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { focusAreaUpdateSchema, isUuid } from "@/lib/validation";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "专注领域不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = focusAreaUpdateSchema.parse(raw);
    const db = await getDb();

    const [updated] = await db
      .update(schema.focusAreas)
      .set({
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.color !== undefined ? { color: data.color } : {}),
        ...(data.icon !== undefined ? { icon: data.icon } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
        ...(data.archived !== undefined ? { archived: data.archived } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.focusAreas.id, id))
      .returning();

    if (!updated) return fail("NOT_FOUND", "专注领域不存在", 404);
    return ok(updated);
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
    if (!isUuid(id)) return fail("NOT_FOUND", "专注领域不存在", 404);
    const db = await getDb();
    const [deleted] = await db
      .delete(schema.focusAreas)
      .where(eq(schema.focusAreas.id, id))
      .returning({ id: schema.focusAreas.id });
    if (!deleted) return fail("NOT_FOUND", "专注领域不存在", 404);
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
