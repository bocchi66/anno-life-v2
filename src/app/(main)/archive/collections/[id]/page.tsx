import type { Metadata } from "next";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getDb, schema } from "@/db";
import { CollectionDetail } from "@/features/collections/collections-view";
import { listLibrary } from "@/lib/library";

export const dynamic = "force-dynamic";

const loadCollection = cache(async (id: string) => {
  const db = await getDb();
  const rows = await db.select().from(schema.collections).where(eq(schema.collections.id, id)).limit(1);
  return rows[0] ?? null;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const col = await loadCollection(id);
  return { title: col?.name ?? "片单" };
}

export default async function CollectionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const col = await loadCollection(id);
  if (!col) notFound();

  const db = await getDb();
  const links = await db
    .select({ entryId: schema.collectionEntries.entryId })
    .from(schema.collectionEntries)
    .where(eq(schema.collectionEntries.collectionId, id));
  const initialEntries = links.length
    ? (await listLibrary({ entryIds: links.map((l) => l.entryId), pageSize: 200, sort: "added" })).entries
    : [];

  return (
    <CollectionDetail
      collection={{
        id: col.id,
        name: col.name,
        description: col.description,
      }}
      initialEntries={initialEntries}
    />
  );
}
