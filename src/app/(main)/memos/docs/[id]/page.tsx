import type { Metadata } from "next";
import { listDocuments } from "@/lib/memos";
import { getDocCategories } from "@/lib/settings";
import { DocsWorkspace } from "@/features/memos/docs-workspace";
import { serializeDocument } from "@/features/memos/types";

export const metadata: Metadata = { title: "长文档" };
export const dynamic = "force-dynamic";

export default async function MemoDocDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [docs, categories] = await Promise.all([
    listDocuments({}).catch(() => []),
    getDocCategories().catch(() => undefined),
  ]);
  return (
    <DocsWorkspace
      initialDocs={docs.map(serializeDocument)}
      initialDocId={id}
      initialCategories={categories}
    />
  );
}
