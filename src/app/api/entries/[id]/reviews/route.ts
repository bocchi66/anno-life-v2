import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { reviewCreateSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const db = await getDb();
    const rows = await db
      .select()
      .from(schema.reviews)
      .where(eq(schema.reviews.entryId, id))
      .orderBy(desc(schema.reviews.createdAt));
    return ok(rows);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const parsed = reviewCreateSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return fail("VALIDATION_ERROR", parsed.error.issues.map((i) => i.message).join("；"), 422);
    }
    const db = await getDb();
    const entries = await db.select().from(schema.entries).where(eq(schema.entries.id, id)).limit(1);
    if (!entries[0]) return fail("NOT_FOUND", "条目不存在", 404);

    const data = parsed.data;
    const inserted = await db
      .insert(schema.reviews)
      .values({
        entryId: id,
        title: data.title || null,
        body: data.body,
        spoiler: data.spoiler ?? false,
        ratingSnapshot:
          data.ratingSnapshot != null && data.ratingSnapshot !== ""
            ? String(data.ratingSnapshot)
            : entries[0].rating,
      })
      .returning();

    await db.update(schema.entries).set({ updatedAt: new Date() }).where(eq(schema.entries.id, id));
    return ok(inserted[0], null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
