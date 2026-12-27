import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { invalidateArchiveCaches } from "@/lib/perf-cache";
import { getItemBundle } from "@/lib/items";
import { isUuid, itemUpdateSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "条目不存在", 404);
    const bundle = await getItemBundle(id);
    if (!bundle) return fail("NOT_FOUND", "条目不存在", 404);
    return ok(bundle.item);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "条目不存在", 404);
    const parsed = itemUpdateSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return fail("VALIDATION_ERROR", parsed.error.issues.map((issue) => issue.message).join("；"), 422);
    }
    const db = await getDb();
    const [existing] = await db.select().from(schema.items).where(eq(schema.items.id, id)).limit(1);
    if (!existing) return fail("NOT_FOUND", "条目不存在", 404);

    const data = parsed.data;
    const updates: Partial<typeof schema.items.$inferInsert> = {
      updatedAt: new Date(),
      metadataUpdatedAt: new Date(),
    };
    if (data.title !== undefined) updates.title = data.title;
    if (data.originalTitle !== undefined) updates.originalTitle = data.originalTitle || null;
    if (data.aliases !== undefined) updates.aliases = data.aliases;
    if (data.type !== undefined) updates.type = data.type;
    if (data.coverUrl !== undefined) {
      updates.coverUrl = data.coverUrl || null;
      if (data.coverUrl !== existing.coverUrl) updates.coverLocal = null;
    }
    if (data.backdropUrl !== undefined) updates.backdropUrl = data.backdropUrl || null;
    if (data.summary !== undefined) updates.summary = data.summary || null;
    if (data.releaseDate !== undefined) updates.releaseDate = data.releaseDate;
    if (data.year !== undefined) updates.year = data.year;
    else if (data.releaseDate) updates.year = Number(data.releaseDate.slice(0, 4));
    if (data.genres !== undefined) updates.genres = data.genres;
    if (data.countries !== undefined) updates.countries = data.countries;
    if (data.languages !== undefined) updates.languages = data.languages;

    const [updated] = await db.update(schema.items).set(updates).where(eq(schema.items.id, id)).returning();
    invalidateArchiveCaches(db);
    return ok(updated);
  } catch (error) {
    return handleRouteError(error);
  }
}
