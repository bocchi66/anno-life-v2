import { eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { invalidateArchiveCaches } from "@/lib/perf-cache";
import { createSyncRun, launch, runMetadataRefreshForItems } from "@/jobs/runner";
import { entryStatusSchema } from "@/lib/validation";
import { statusLabel } from "@/lib/media";
import { todayISO } from "@/lib/utils";

const bulkSchema = z
  .object({
    ids: z.array(z.string().uuid()).min(1).max(200),
    action: z.enum(["delete", "status", "favorite", "refresh"]),
    status: entryStatusSchema.optional(),
    favorite: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.action === "status" && !value.status) {
      ctx.addIssue({ code: "custom", message: "缺少目标状态", path: ["status"] });
    }
    if (value.action === "favorite" && typeof value.favorite !== "boolean") {
      ctx.addIssue({ code: "custom", message: "缺少收藏值", path: ["favorite"] });
    }
  });

export async function POST(request: Request) {
  try {
    const parsed = bulkSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return fail("VALIDATION_ERROR", parsed.error.issues.map((issue) => issue.message).join("；"), 422);
    }

    const { ids: rawIds, action, status, favorite } = parsed.data;
    const ids = [...new Set(rawIds)];
    const db = await getDb();

    const rows = await db
      .select({
        id: schema.entries.id,
        itemId: schema.entries.itemId,
        status: schema.entries.status,
        type: schema.items.type,
      })
      .from(schema.entries)
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(inArray(schema.entries.id, ids));

    if (!rows.length) return fail("NOT_FOUND", "条目不存在", 404);

    if (action === "refresh") {
      const run = await createSyncRun("metadata.bulk_refresh");
      const itemIds = [...new Set(rows.map((row) => row.itemId))];
      launch(run.id, () => runMetadataRefreshForItems(run.id, itemIds));
      return ok({ queued: itemIds.length, syncRunId: run.id });
    }

    if (action === "delete") {
      const itemIds = [...new Set(rows.map((row) => row.itemId))];
      await db.delete(schema.items).where(inArray(schema.items.id, itemIds));
      invalidateArchiveCaches(db);
      return ok({ updated: rows.length, deleted: rows.length });
    }

    if (action === "favorite") {
      const value = favorite === true;
      await db
        .update(schema.entries)
        .set({ favorite: value, updatedAt: new Date() })
        .where(inArray(schema.entries.id, rows.map((row) => row.id)));
      return ok({ updated: rows.length, favorite: value });
    }

    const target = status!;
    const patch: Partial<typeof schema.entries.$inferInsert> = {
      status: target,
      updatedAt: new Date(),
    };
    if (target === "in_progress" || target === "long_term") {
      patch.startedAt = sqlCoalesceToday(schema.entries.startedAt);
      patch.finishedAt = null;
    }
    if (target === "completed") {
      patch.finishedAt = sqlCoalesceToday(schema.entries.finishedAt);
    }

    await db
      .update(schema.entries)
      .set(patch)
      .where(inArray(schema.entries.id, rows.map((row) => row.id)));

    const logs = rows
      .filter((row) => row.status !== target && row.type !== "game")
      .map((row) => ({
        entryId: row.id,
        kind: "status_change" as const,
        occurredAt: new Date(),
        content: `状态：${statusLabel(row.type, row.status)} → ${statusLabel(row.type, target)}`,
        meta: { from: row.status, to: target, bulk: true },
      }));
    if (logs.length) await db.insert(schema.logs).values(logs);
    invalidateArchiveCaches(db);

    return ok({ updated: rows.length, status: target });
  } catch (error) {
    return handleRouteError(error);
  }
}

/** COALESCE(started_at, today) without inventing a date for rows that have one. */
function sqlCoalesceToday(
  column: typeof schema.entries.startedAt | typeof schema.entries.finishedAt,
) {
  return sql`COALESCE(${column}, ${todayISO()})` as unknown as string;
}
