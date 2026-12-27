import type { Metadata } from "next";
import { desc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { CollectionsView } from "@/features/collections/collections-view";

export const metadata: Metadata = { title: "片单" };
export const dynamic = "force-dynamic";

export default async function CollectionsPage() {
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

  const coversByCollection = new Map<string, string[]>();
  for (const row of rows) {
    const covers = await db
      .select({ coverUrl: schema.items.coverUrl })
      .from(schema.collectionEntries)
      .innerJoin(schema.entries, eq(schema.entries.id, schema.collectionEntries.entryId))
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(eq(schema.collectionEntries.collectionId, row.collection.id))
      .orderBy(schema.collectionEntries.ordering)
      .limit(4);
    coversByCollection.set(
      row.collection.id,
      covers.map((cover) => cover.coverUrl).filter((url): url is string => Boolean(url)),
    );
  }

  return (
    <CollectionsView
      collections={rows.map((row) => ({
        ...row.collection,
        count: row.count,
        updatedAt: row.collection.updatedAt.toISOString(),
        covers: coversByCollection.get(row.collection.id) ?? [],
      }))}
    />
  );
}
