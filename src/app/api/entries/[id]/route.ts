import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { invalidateArchiveCaches } from "@/lib/perf-cache";
import { entryUpdateSchema, isUuid } from "@/lib/validation";
import { statusLabel } from "@/lib/media";
import { todayISO } from "@/lib/utils";

type Ctx = { params: Promise<{ id: string }> };

async function loadEntry(id: string) {
  const db = await getDb();
  const rows = await db
    .select({ entry: schema.entries, item: schema.items })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .where(eq(schema.entries.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function GET(_request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "条目不存在", 404);
    const row = await loadEntry(id);
    if (!row) return fail("NOT_FOUND", "条目不存在", 404);
    const db = await getDb();
    const [logs, reviews] = await Promise.all([
      db.select().from(schema.logs).where(eq(schema.logs.entryId, id)).orderBy(schema.logs.occurredAt),
      db.select().from(schema.reviews).where(eq(schema.reviews.entryId, id)),
    ]);
    return ok({ ...row, logs, reviews });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "条目不存在", 404);
    const existing = await loadEntry(id);
    if (!existing) return fail("NOT_FOUND", "条目不存在", 404);

    const parsed = entryUpdateSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return fail("VALIDATION_ERROR", parsed.error.issues.map((i) => i.message).join("；"), 422);
    }
    const data = parsed.data;
    const db = await getDb();
    const { entry, item } = existing;

    const updates: Partial<typeof schema.entries.$inferInsert> = { updatedAt: new Date() };
    if (data.status) updates.status = data.status;
    if (data.rating !== undefined) updates.rating = data.rating === null ? null : String(data.rating);
    if (data.progress !== undefined) updates.progress = data.progress === null ? null : Math.max(0, Math.round(data.progress));
    if (data.progressTotal !== undefined)
      updates.progressTotal = data.progressTotal === null ? null : Math.max(0, Math.round(data.progressTotal));
    if (data.totalTimeMin !== undefined)
      updates.totalTimeMin = data.totalTimeMin === null ? null : Math.max(0, Math.round(data.totalTimeMin));
    if (data.startedAt !== undefined) updates.startedAt = data.startedAt;
    if (data.finishedAt !== undefined) updates.finishedAt = data.finishedAt;
    if (data.completion) updates.completion = data.completion;
    if (data.platform !== undefined) updates.platform = data.platform || null;
    if (data.favorite !== undefined) updates.favorite = data.favorite;
    if (data.privateNote !== undefined) updates.privateNote = data.privateNote;
    if (data.source) updates.source = data.source;

    if (data.status === "completed" && data.finishedAt === undefined && !entry.finishedAt) {
      updates.finishedAt = todayISO();
    }
    if (
      (data.status === "in_progress" || data.status === "long_term") &&
      data.startedAt === undefined &&
      !entry.startedAt
    ) {
      updates.startedAt = todayISO();
    }
    if ((data.status === "in_progress" || data.status === "long_term") && data.finishedAt === undefined) {
      updates.finishedAt = null;
    }

    await db.update(schema.entries).set(updates).where(eq(schema.entries.id, id));

    if (data.status && data.status !== entry.status && item.type !== "game") {
      await db.insert(schema.logs).values({
        entryId: id,
        kind: "status_change",
        occurredAt: new Date(),
        content: `状态：${statusLabel(item.type, entry.status)} → ${statusLabel(item.type, data.status)}`,
        meta: { from: entry.status, to: data.status },
      });
    }

    const updated = await loadEntry(id);
    invalidateArchiveCaches(db);
    return ok(updated);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(_request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "条目不存在", 404);
    const existing = await loadEntry(id);
    if (!existing) return fail("NOT_FOUND", "条目不存在", 404);
    const db = await getDb();
    await db.delete(schema.items).where(eq(schema.items.id, existing.item.id));
    invalidateArchiveCaches(db);
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
