import { and, eq, inArray, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { isUuid, memoRelationCreateSchema } from "@/lib/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "Memo 不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = memoRelationCreateSchema.parse(raw);

    if (id === data.relatedMemoId) {
      return fail("VALIDATION_ERROR", "不能关联 Memo 自身", 400);
    }

    const db = await getDb();
    const existingMemos = await db
      .select({ id: schema.memos.id })
      .from(schema.memos)
      .where(inArray(schema.memos.id, [id, data.relatedMemoId]));

    if (existingMemos.length < 2) {
      return fail("NOT_FOUND", "关联的 Memo 不存在", 404);
    }

    const [relation] = await db
      .insert(schema.memoRelations)
      .values({
        memoId: id,
        relatedMemoId: data.relatedMemoId,
        relationType: data.relationType,
      })
      .onConflictDoNothing()
      .returning();

    return ok(relation ?? { memoId: id, relatedMemoId: data.relatedMemoId, relationType: data.relationType }, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "Memo 不存在", 404);
    const url = new URL(request.url);
    let relatedMemoId = url.searchParams.get("relatedMemoId");
    if (!relatedMemoId) {
      const body = await readJson<{ relatedMemoId?: string }>(request).catch(() => null);
      relatedMemoId = body?.relatedMemoId ?? null;
    }
    if (!relatedMemoId || !isUuid(relatedMemoId)) {
      return fail("VALIDATION_ERROR", "缺少合法的 relatedMemoId", 400);
    }

    const db = await getDb();
    await db
      .delete(schema.memoRelations)
      .where(
        or(
          and(
            eq(schema.memoRelations.memoId, id),
            eq(schema.memoRelations.relatedMemoId, relatedMemoId),
          ),
          and(
            eq(schema.memoRelations.memoId, relatedMemoId),
            eq(schema.memoRelations.relatedMemoId, id),
          ),
        ),
      );

    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
