import type { Metadata } from "next";
import { listDocumentFolders } from "@/lib/doc-folders-server";
import { listDocuments } from "@/lib/memos";
import { DocsWorkspace } from "@/features/memos/docs-workspace";
import { serializeDocument, serializeDocumentFolder } from "@/features/memos/types";

export const metadata: Metadata = { title: "长文档" };
export const dynamic = "force-dynamic";

export default async function MemoDocDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const folders = await listDocumentFolders().catch(() => []);
  const docs = await listDocuments({}).catch(() => []);
  return (
    <DocsWorkspace
      initialDocs={docs.map(serializeDocument)}
      initialFolders={folders.map(serializeDocumentFolder)}
      initialDocId={id}
    />
  );
}
