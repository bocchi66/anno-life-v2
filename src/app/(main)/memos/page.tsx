import type { Metadata } from "next";
import { getMemoStats, listMemosWithRelations } from "@/lib/memos";
import { MemoStream } from "@/features/memos/memo-stream";
import { serializeMemo } from "@/features/memos/types";

export const metadata: Metadata = { title: "Memos 笔记" };
export const dynamic = "force-dynamic";

export default async function MemosPage({
  searchParams,
}: {
  searchParams: Promise<{ tag?: string; date?: string }>;
}) {
  const { tag, date } = await searchParams;
  const initialTag = tag?.trim() ?? "";
  const initialDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "";

  const [memosResult, stats] = await Promise.all([
    listMemosWithRelations({
      tag: initialTag || undefined,
      date: initialDate || undefined,
      pageSize: 50,
    }),
    getMemoStats(),
  ]);

  return (
    <MemoStream
      initialMemos={memosResult.rows.map(serializeMemo)}
      initialTotal={memosResult.total}
      initialStats={stats}
      initialTag={initialTag}
      initialDate={initialDate}
    />
  );
}
