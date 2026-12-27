import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { invalidateMemoCountsCache } from "@/lib/perf-cache";
import { getMemoWithRelations, mergeMemoTags } from "@/lib/memos";
import { cleanupUnreferencedUploads } from "@/lib/uploads";
import { isUuid, memoUpdateSchema } from "@/lib/validation";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "Memo 不存在", 404);
    const memo = await getMemoWithRelations(id);
    if (!memo) return fail("NOT_FOUND", "Memo 不存在", 404);
    return ok(memo);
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
    if (!isUuid(id)) return fail("NOT_FOUND", "Memo 不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = memoUpdateSchema.parse(raw);

    const db = await getDb();
    const [existing] = await db
      .select()
      .from(schema.memos)
      .where(eq(schema.memos.id, id))
      .limit(1);
    if (!existing) return fail("NOT_FOUND", "Memo 不存在", 404);

    const nextValues: Partial<typeof schema.memos.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (data.content !== undefined) {
      nextValues.content = data.content;
      nextValues.tags = mergeMemoTags(data.content, data.tags);
    } else if (data.tags !== undefined) {
      nextValues.tags = data.tags;
    }
    if (data.pinned !== undefined) nextValues.pinned = data.pinned;
    if (data.archived !== undefined) nextValues.archived = data.archived;
    if (data.attachmentIds !== undefined) nextValues.attachmentIds = data.attachmentIds;
    if (data.linkedItemId !== undefined) nextValues.linkedItemId = data.linkedItemId;

    await db.update(schema.memos).set(nextValues).where(eq(schema.memos.id, id));

    if (data.attachmentIds?.length) {
      await db
        .update(schema.attachments)
        .set({ entityType: "memo", entityId: id })
        .where(inArray(schema.attachments.id, data.attachmentIds));
    }

    if (data.attachmentIds !== undefined) {
      const removedIds = (existing.attachmentIds ?? []).filter(
        (aid) => !data.attachmentIds!.includes(aid),
      );
      if (removedIds.length > 0) {
        await cleanupUnreferencedUploads(removedIds, db);
      }
    }

    const hydrated = await getMemoWithRelations(id, db);
    if (data.archived !== undefined) invalidateMemoCountsCache(db);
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
    if (!isUuid(id)) return fail("NOT_FOUND", "Memo 不存在", 404);
    const db = await getDb();
    const [deleted] = await db
      .delete(schema.memos)
      .where(eq(schema.memos.id, id))
      .returning({
        id: schema.memos.id,
        attachmentIds: schema.memos.attachmentIds,
      });
    if (!deleted) return fail("NOT_FOUND", "Memo 不存在", 404);
    if (deleted.attachmentIds?.length) {
      await cleanupUnreferencedUploads(deleted.attachmentIds, db);
    }
    invalidateMemoCountsCache(db);
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
