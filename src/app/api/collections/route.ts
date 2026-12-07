import { desc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { collectionSchema } from "@/lib/validation";

export async function GET() {
  try {
    const db = await getDb();
    const rows = await db
      .select({
        collection: schema.collections,
        count: sql<number>`count(${schema.collectionEntries.entryId})::int`,
      })
      .from(schema.collections)
      .leftJoin(schema.collectionEntries, eq(schema.collectionEntries.collectionId, schema.collections.id))
      .groupBy(schema.collections.id)
      .orderBy(desc(schema.collections.updatedAt));
    return ok(rows.map((row) => ({ ...row.collection, count: row.count })));
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const parsed = collectionSchema.safeParse(await readJson(request));
    if (!parsed.success) return fail("VALIDATION_ERROR", "请填写片单名称", 422);
    const db = await getDb();
    const inserted = await db
      .insert(schema.collections)
      .values({ name: parsed.data.name, description: parsed.data.description ?? null })
      .returning();
    const collection = inserted[0];
    if (parsed.data.entryIds?.length) {
      await db
        .insert(schema.collectionEntries)
        .values(parsed.data.entryIds.map((entryId, index) => ({ collectionId: collection.id, entryId, ordering: index })))
        .onConflictDoNothing();
    }
    return ok(collection, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
