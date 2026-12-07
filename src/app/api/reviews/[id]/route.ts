import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(_request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const db = await getDb();
    await db.delete(schema.reviews).where(eq(schema.reviews.id, id));
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const body = (await request.json()) as {
      title?: string | null;
      body?: string;
      spoiler?: boolean;
      ratingSnapshot?: string | number | null;
    };
    const db = await getDb();
    const updates: Partial<typeof schema.reviews.$inferInsert> = { updatedAt: new Date() };
    if (body.title !== undefined) updates.title = body.title?.trim() ? body.title : null;
    if (body.body !== undefined) updates.body = body.body;
    if (body.spoiler !== undefined) updates.spoiler = body.spoiler;
    if (body.ratingSnapshot !== undefined)
      updates.ratingSnapshot = body.ratingSnapshot === null ? null : String(body.ratingSnapshot);
    await db.update(schema.reviews).set(updates).where(eq(schema.reviews.id, id));
    const rows = await db.select().from(schema.reviews).where(eq(schema.reviews.id, id)).limit(1);
    if (!rows[0]) return fail("NOT_FOUND", "感想不存在", 404);
    return ok(rows[0]);
  } catch (error) {
    return handleRouteError(error);
  }
}
