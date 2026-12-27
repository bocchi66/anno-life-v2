import { inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { handleRouteError, ok, readJson } from "@/lib/api";
import { invalidateMemoCountsCache } from "@/lib/perf-cache";
import { getMemoWithRelations, listMemosWithRelations, mergeMemoTags } from "@/lib/memos";
import { memoCreateSchema } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const tag = url.searchParams.get("tag") || undefined;
    const date = url.searchParams.get("date") || undefined;
    const q = url.searchParams.get("q") || undefined;
    const archived = url.searchParams.get("archived") === "1";
    const hasAttachments = url.searchParams.get("hasAttachments") === "1";
    const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize")) || 30));

    const result = await listMemosWithRelations({
      tag,
      date,
      q,
      archived,
      hasAttachments,
      page,
      pageSize,
    });

    return ok(result.rows, {
      page: result.page,
      pageSize: result.pageSize,
      total: result.total,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    const data = memoCreateSchema.parse(raw);
    const tags = mergeMemoTags(data.content, data.tags);
    const db = await getDb();

    const [created] = await db
      .insert(schema.memos)
      .values({
        content: data.content,
        tags,
        pinned: data.pinned,
        attachmentIds: data.attachmentIds,
        linkedItemId: data.linkedItemId ?? null,
        source: data.source,
      })
      .returning();

    if (created && data.attachmentIds.length > 0) {
      await db
        .update(schema.attachments)
        .set({ entityType: "memo", entityId: created.id })
        .where(inArray(schema.attachments.id, data.attachmentIds));
    }

    const hydrated = await getMemoWithRelations(created.id, db);
    invalidateMemoCountsCache(db);
    return ok(hydrated, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
