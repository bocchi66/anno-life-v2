import type { Metadata } from "next";
import { getMemoStats, listMemosWithRelations } from "@/lib/memos";
import { MemoStream } from "@/features/memos/memo-stream";
import { serializeMemo } from "@/features/memos/types";

export const metadata: Metadata = { title: "Memos 笔记" };
export const dynamic = "force-dynamic";

export default async function MemosPage() {
  const [memosResult, stats] = await Promise.all([
    listMemosWithRelations({ pageSize: 50 }),
    getMemoStats(),
  ]);

  return (
    <MemoStream
      initialMemos={memosResult.rows.map(serializeMemo)}
      initialTotal={memosResult.total}
      initialStats={stats}
    />
  );
}
