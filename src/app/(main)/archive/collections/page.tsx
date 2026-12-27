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

  const coverResult = rows.length
    ? await db.execute<{ collection_id: string; cover_url: string | null }>(sql`
        WITH ranked AS (
          SELECT
            ce.collection_id,
            i.cover_url,
            ROW_NUMBER() OVER (PARTITION BY ce.collection_id ORDER BY ce.ordering ASC) AS rn
          FROM collection_entries ce
          INNER JOIN entries e ON e.id = ce.entry_id
          INNER JOIN items i ON i.id = e.item_id
        )
        SELECT collection_id, cover_url
        FROM ranked
        WHERE rn <= 4 AND cover_url IS NOT NULL
        ORDER BY collection_id, rn
      `)
    : { rows: [] };

  const coversByCollection = new Map<string, string[]>();
  for (const r of coverResult.rows) {
    if (!r.cover_url) continue;
    const list = coversByCollection.get(r.collection_id) ?? [];
    list.push(r.cover_url);
    coversByCollection.set(r.collection_id, list);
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
