import type { Metadata } from "next";
import { listDocuments } from "@/lib/memos";
import { DocsWorkspace } from "@/features/memos/docs-workspace";
import { serializeDocument } from "@/features/memos/types";

export const metadata: Metadata = { title: "长文档" };
export const dynamic = "force-dynamic";

export default async function MemoDocsPage() {
  const docs = await listDocuments({});
  return <DocsWorkspace initialDocs={docs.map(serializeDocument)} />;
}
