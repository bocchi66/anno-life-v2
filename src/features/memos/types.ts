import type { Document, DocumentFolder, MediaType } from "@/db/schema";
import { DEFAULT_DOC_CATEGORIES } from "@/lib/doc-categories";
import type { MemoAttachmentInfo, MemoHydrated, MemoStatsResult } from "@/lib/memos";

export const DOC_CATEGORIES = DEFAULT_DOC_CATEGORIES;

export type MemoAttachment = MemoAttachmentInfo;

export interface MemoRelationItem {
  id: string;
  relatedMemoId: string;
  relationType: string;
  direction: "outgoing" | "incoming";
  preview: string;
  createdAt: string;
}

export interface MemoItem {
  id: string;
  content: string;
  tags: string[];
  pinned: boolean;
  archived: boolean;
  attachmentIds: string[];
  linkedItemId: string | null;
  linkedItem: { id: string; title: string; type: MediaType } | null;
  source: string;
  createdAt: string;
  updatedAt: string;
  attachments: MemoAttachment[];
  relations: MemoRelationItem[];
}

export type MemoStatsData = MemoStatsResult;

export interface DocumentFolderItem {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentItem {
  id: string;
  title: string;
  category: string;
  folderId: string | null;
  content: string;
  tags: string[];
  pinned: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TagTreeNode {
  name: string;
  fullPath: string;
  count: number;
  children: TagTreeNode[];
}

export function serializeMemo(memo: MemoHydrated): MemoItem {
  return {
    ...memo,
    createdAt: new Date(memo.createdAt).toISOString(),
    updatedAt: new Date(memo.updatedAt).toISOString(),
    relations: (memo.relations ?? []).map((rel) => ({
      ...rel,
      createdAt: new Date(rel.createdAt).toISOString(),
    })),
  };
}

export function serializeDocumentFolder(folder: DocumentFolder): DocumentFolderItem {
  return {
    id: folder.id,
    name: folder.name,
    parentId: folder.parentId ?? null,
    sortOrder: folder.sortOrder,
    createdAt: new Date(folder.createdAt).toISOString(),
    updatedAt: new Date(folder.updatedAt).toISOString(),
  };
}

export function serializeDocument(doc: Document): DocumentItem {
  return {
    ...doc,
    folderId: doc.folderId ?? null,
    createdAt: new Date(doc.createdAt).toISOString(),
    updatedAt: new Date(doc.updatedAt).toISOString(),
  };
}

export function buildTagTree(tagCounts: Array<{ tag: string; count: number }>): TagTreeNode[] {
  const rootMap = new Map<string, TagTreeNode>();

  for (const { tag, count } of tagCounts) {
    const parts = tag.split("/").filter(Boolean);
    if (parts.length === 0) continue;

    let currentMap = rootMap;
    let currentPath = "";
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i]!;
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      let node = currentMap.get(part);
      if (!node) {
        node = { name: part, fullPath: currentPath, count: 0, children: [] };
        currentMap.set(part, node);
      }
      if (i === parts.length - 1) {
        node.count += count;
      }
      const nextMap = new Map<string, TagTreeNode>();
      for (const child of node.children) nextMap.set(child.name, child);
      currentMap = nextMap;
      if (i < parts.length - 1) {
        // Keep children array linked to node
        const nextPart = parts[i + 1]!;
        let nextNode = node.children.find((c) => c.name === nextPart);
        if (!nextNode) {
          nextNode = {
            name: nextPart,
            fullPath: `${currentPath}/${nextPart}`,
            count: 0,
            children: [],
          };
          node.children.push(nextNode);
        }
        currentMap.set(nextPart, nextNode);
      }
    }
  }

  function sumAndSort(nodes: TagTreeNode[]): TagTreeNode[] {
    for (const node of nodes) {
      node.children = sumAndSort(node.children);
      const childSum = node.children.reduce((acc, c) => acc + c.count, 0);
      if (node.count === 0 && childSum > 0) {
        node.count = childSum;
      }
    }
    return nodes.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-CN"));
  }

  return sumAndSort([...rootMap.values()]);
}

export { uploadImageFile } from "@/lib/markdown-images";
