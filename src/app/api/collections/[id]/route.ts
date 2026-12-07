import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { listLibrary } from "@/lib/library";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const db = await getDb();
    const rows = await db.select().from(schema.collections).where(eq(schema.collections.id, id)).limit(1);
    if (!rows[0]) return fail("NOT_FOUND", "片单不存在", 404);
    const links = await db
      .select({ entryId: schema.collectionEntries.entryId })
      .from(schema.collectionEntries)
      .where(eq(schema.collectionEntries.collectionId, id));
    const entries = links.length
      ? await listLibrary({ entryIds: links.map((l) => l.entryId), pageSize: 200, sort: "added" })
      : { entries: [], total: 0 };
    return ok({ ...rows[0], entries: entries.entries });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const body = (await readJson<{ name?: string; description?: string | null }>(request)) ?? {};
    const db = await getDb();
    const updates: Partial<typeof schema.collections.$inferInsert> = { updatedAt: new Date() };
    if (body.name?.trim()) updates.name = body.name.trim();
    if (body.description !== undefined) updates.description = body.description;
    await db.update(schema.collections).set(updates).where(eq(schema.collections.id, id));
    const rows = await db.select().from(schema.collections).where(eq(schema.collections.id, id)).limit(1);
    if (!rows[0]) return fail("NOT_FOUND", "片单不存在", 404);
    return ok(rows[0]);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(_request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const db = await getDb();
    await db.delete(schema.collections).where(eq(schema.collections.id, id));
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
