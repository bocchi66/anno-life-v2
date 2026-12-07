import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { logUpdateSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const db = await getDb();
    const rows = await db.select().from(schema.logs).where(eq(schema.logs.id, id)).limit(1);
    const existing = rows[0];
    if (!existing) return fail("NOT_FOUND", "日志不存在", 404);

    const parsed = logUpdateSchema.safeParse(await readJson(request));
    if (!parsed.success) return fail("VALIDATION_ERROR", "参数校验失败", 422);
    const data = parsed.data;

    const updates: Partial<typeof schema.logs.$inferInsert> = {};
    if (data.durationMin !== undefined) updates.durationMin = data.durationMin;
    if (data.progressFrom !== undefined) updates.progressFrom = data.progressFrom;
    if (data.progressTo !== undefined) updates.progressTo = data.progressTo;
    if (data.content !== undefined) updates.content = data.content;
    if (data.occurredAt) updates.occurredAt = new Date(data.occurredAt);
    if (data.meta) updates.meta = data.meta;

    await db.update(schema.logs).set(updates).where(eq(schema.logs.id, id));

    if (data.durationMin !== undefined && data.durationMin !== existing.durationMin) {
      const entryRows = await db
        .select()
        .from(schema.entries)
        .where(eq(schema.entries.id, existing.entryId))
        .limit(1);
      const entry = entryRows[0];
      if (entry) {
        const delta = (data.durationMin ?? 0) - (existing.durationMin ?? 0);
        await db
          .update(schema.entries)
          .set({
            totalTimeMin: Math.max(0, (entry.totalTimeMin ?? 0) + delta),
            updatedAt: new Date(),
          })
          .where(eq(schema.entries.id, entry.id));
      }
    }

    const updated = await db.select().from(schema.logs).where(eq(schema.logs.id, id)).limit(1);
    return ok(updated[0]);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(_request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const db = await getDb();
    const rows = await db.select().from(schema.logs).where(eq(schema.logs.id, id)).limit(1);
    const existing = rows[0];
    if (!existing) return fail("NOT_FOUND", "日志不存在", 404);

    await db.delete(schema.logs).where(eq(schema.logs.id, id));

    const remaining = await db
      .select({ progressTo: schema.logs.progressTo })
      .from(schema.logs)
      .where(eq(schema.logs.entryId, existing.entryId));
    const maxProgress = remaining.reduce((max, row) => Math.max(max, row.progressTo ?? 0), 0);

    const entryRows = await db
      .select()
      .from(schema.entries)
      .where(eq(schema.entries.id, existing.entryId))
      .limit(1);
    const entry = entryRows[0];
    if (entry) {
      await db
        .update(schema.entries)
        .set({
          progress: maxProgress || entry.progress,
          totalTimeMin: Math.max(0, (entry.totalTimeMin ?? 0) - (existing.durationMin ?? 0)),
          updatedAt: new Date(),
        })
        .where(eq(schema.entries.id, entry.id));
    }

    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
