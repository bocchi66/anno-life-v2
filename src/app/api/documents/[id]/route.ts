import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import {
  DocFolderError,
  resolveDocumentCategoryForFolder,
} from "@/lib/doc-folders-server";
import { getDocumentById } from "@/lib/memos";
import { deleteUploadById } from "@/lib/uploads";
import { documentUpdateSchema, isUuid } from "@/lib/validation";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "文档不存在", 404);
    const doc = await getDocumentById(id);
    if (!doc) return fail("NOT_FOUND", "文档不存在", 404);
    return ok(doc);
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
    if (!isUuid(id)) return fail("NOT_FOUND", "文档不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = documentUpdateSchema.parse(raw);

    const db = await getDb();
    const resolvedCategory =
      data.folderId !== undefined
        ? await resolveDocumentCategoryForFolder(data.folderId, db)
        : data.category;

    const [updated] = await db
      .update(schema.documents)
      .set({
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(resolvedCategory !== undefined ? { category: resolvedCategory } : {}),
        ...(data.folderId !== undefined ? { folderId: data.folderId } : {}),
        ...(data.content !== undefined ? { content: data.content } : {}),
        ...(data.tags !== undefined ? { tags: data.tags } : {}),
        ...(data.pinned !== undefined ? { pinned: data.pinned } : {}),
        ...(data.archived !== undefined ? { archived: data.archived } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.documents.id, id))
      .returning();

    if (!updated) return fail("NOT_FOUND", "文档不存在", 404);
    return ok(updated);
  } catch (error) {
    if (error instanceof DocFolderError) {
      return fail(error.code, error.message, error.status);
    }
    return handleRouteError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "文档不存在", 404);
    const db = await getDb();
    const [deleted] = await db
      .delete(schema.documents)
      .where(eq(schema.documents.id, id))
      .returning({ id: schema.documents.id });
    if (!deleted) return fail("NOT_FOUND", "文档不存在", 404);

    const linkedAttachments = await db
      .select({ id: schema.attachments.id })
      .from(schema.attachments)
      .where(
        and(
          eq(schema.attachments.entityType, "document"),
          eq(schema.attachments.entityId, id),
        ),
      );
    for (const att of linkedAttachments) {
      await deleteUploadById(att.id, db);
    }

    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
