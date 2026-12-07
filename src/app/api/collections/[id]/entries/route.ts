import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const body = (await readJson<{ entryId?: string; action?: "add" | "remove" }>(request)) ?? {};
    if (!body.entryId) return fail("VALIDATION_ERROR", "缺少 entryId", 422);
    const db = await getDb();

    if (body.action === "remove") {
      await db
        .delete(schema.collectionEntries)
        .where(
          and(
            eq(schema.collectionEntries.collectionId, id),
            eq(schema.collectionEntries.entryId, body.entryId),
          ),
        );
    } else {
      await db
        .insert(schema.collectionEntries)
        .values({ collectionId: id, entryId: body.entryId })
        .onConflictDoNothing();
    }
    await db.update(schema.collections).set({ updatedAt: new Date() }).where(eq(schema.collections.id, id));
    return ok({ updated: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
