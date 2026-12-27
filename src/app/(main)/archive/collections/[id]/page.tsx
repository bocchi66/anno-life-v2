import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getDb, schema } from "@/db";
import { CollectionDetail } from "@/features/collections/collections-view";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const db = await getDb();
  const rows = await db.select().from(schema.collections).where(eq(schema.collections.id, id)).limit(1);
  return { title: rows[0]?.name ?? "片单" };
}

export default async function CollectionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const db = await getDb();
  const rows = await db.select().from(schema.collections).where(eq(schema.collections.id, id)).limit(1);
  if (!rows[0]) notFound();

  return (
    <CollectionDetail
      collection={{
        id: rows[0].id,
        name: rows[0].name,
        description: rows[0].description,
      }}
    />
  );
}
