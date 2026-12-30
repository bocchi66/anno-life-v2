"use client";

import { Fragment, useCallback, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  FilePlus2,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Trash2,
} from "lucide-react";
import { useContextMenu, type ContextMenuPayload } from "@/components/ui/context-menu";
import {
  ROOT_DOC_CATEGORY,
  buildFolderPathMap,
  compareFolders,
  countDocsInSubtree,
  isFolderMoveValid,
} from "@/lib/doc-folders";
import { cn, formatRelative } from "@/lib/utils";
import type { DocumentFolderItem, DocumentItem } from "./types";

export type DocSortMode = "updated" | "created" | "title";

const DND_MIME = "application/x-anon-doc-node";

type DragNodePayload =
  | { kind: "doc"; id: string }
  | { kind: "folder"; id: string };

export interface DocFolderTreeProps {
  folders: DocumentFolderItem[];
  docs: DocumentItem[];
  filteredDocs: DocumentItem[];
  isFiltering: boolean;
  sortBy: DocSortMode;
  activeDocId: string | null;
  selectedFolderId: string | null;
  expandedIds: Set<string>;
  onSelectFolder: (folderId: string | null) => void;
  onToggleExpand: (folderId: string) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  onSelectDoc: (docId: string) => void;
  onCreateDocInFolder: (folderId: string | null) => void;
  onCreateFolder: (parentId: string | null) => void;
  onRenameFolder: (folder: DocumentFolderItem) => void;
  onMoveFolderRequest: (folder: DocumentFolderItem) => void;
  onDeleteFolderRequest: (folder: DocumentFolderItem) => void;
  onRenameDocRequest: (doc: DocumentItem) => void;
  onMoveDocRequest: (doc: DocumentItem) => void;
  onTogglePinDoc: (doc: DocumentItem) => void;
  onExportDoc: (doc: DocumentItem) => void;
  onDeleteDocRequest: (doc: DocumentItem) => void;
  onMoveDocToFolder: (docId: string, targetFolderId: string | null) => void;
  onMoveFolderToParent: (folderId: string, targetParentId: string | null) => void;
  onResetFilters: () => void;
}

export function DocFolderTree({
  folders,
  docs,
  filteredDocs,
  isFiltering,
  sortBy,
  activeDocId,
  selectedFolderId,
  expandedIds,
  onSelectFolder,
  onToggleExpand,
  onExpandAll,
  onCollapseAll,
  onSelectDoc,
  onCreateDocInFolder,
  onCreateFolder,
  onRenameFolder,
  onMoveFolderRequest,
  onDeleteFolderRequest,
  onRenameDocRequest,
  onMoveDocRequest,
  onTogglePinDoc,
  onExportDoc,
  onDeleteDocRequest,
  onMoveDocToFolder,
  onMoveFolderToParent,
  onResetFilters,
}: DocFolderTreeProps) {
  const { openContextMenu, openContextMenuAt } = useContextMenu();
  const [dragNode, setDragNode] = useState<DragNodePayload | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | "root" | null>(null);

  const folderById = useMemo(() => {
    const map = new Map<string, DocumentFolderItem>();
    for (const folder of folders) map.set(folder.id, folder);
    return map;
  }, [folders]);

  const docById = useMemo(() => {
    const map = new Map<string, DocumentItem>();
    for (const doc of docs) map.set(doc.id, doc);
    return map;
  }, [docs]);

  const folderPathMap = useMemo(() => buildFolderPathMap(folders), [folders]);
  const subtreeDocCounts = useMemo(() => countDocsInSubtree(folders, docs), [folders, docs]);

  const sortDocs = useCallback(
    (items: DocumentItem[]) =>
      [...items].sort((a, b) => {
        const pinDiff = Number(b.pinned) - Number(a.pinned);
        if (pinDiff !== 0) return pinDiff;
        if (sortBy === "title") return a.title.localeCompare(b.title, "zh-CN");
        if (sortBy === "created") {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }),
    [sortBy],
  );

  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, DocumentFolderItem[]>();
    for (const folder of folders) {
      const parentId =
        folder.parentId && folderById.has(folder.parentId) && folder.parentId !== folder.id
          ? folder.parentId
          : null;
      const list = map.get(parentId) ?? [];
      list.push(folder);
      map.set(parentId, list);
    }
    for (const list of map.values()) {
      list.sort(compareFolders);
    }
    return map;
  }, [folderById, folders]);

  const docsByFolder = useMemo(() => {
    const map = new Map<string | null, DocumentItem[]>();
    for (const doc of docs) {
      const key = doc.folderId && folderById.has(doc.folderId) ? doc.folderId : null;
      const list = map.get(key) ?? [];
      list.push(doc);
      map.set(key, list);
    }
    for (const [key, list] of map.entries()) {
      map.set(key, sortDocs(list));
    }
    return map;
  }, [docs, folderById, sortDocs]);

  const canDropInto = useCallback(
    (payload: DragNodePayload | null, targetFolderId: string | null): boolean => {
      if (!payload) return false;
      if (payload.kind === "doc") {
        const doc = docById.get(payload.id);
        if (!doc) return false;
        const currentFolder = doc.folderId && folderById.has(doc.folderId) ? doc.folderId : null;
        return currentFolder !== targetFolderId;
      }
      const folder = folderById.get(payload.id);
      if (!folder) return false;
      if (folder.parentId === targetFolderId) return false;
      return isFolderMoveValid(payload.id, targetFolderId, folders);
    },
    [docById, folderById, folders],
  );

  function parseDragPayload(dataTransfer: DataTransfer | null): DragNodePayload | null {
    if (!dataTransfer) return dragNode;
    const raw = dataTransfer.getData(DND_MIME);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as DragNodePayload;
        if (
          (parsed.kind === "doc" || parsed.kind === "folder") &&
          typeof parsed.id === "string"
        ) {
          return parsed;
        }
      } catch {
        // fallback to in-memory dragNode
      }
    }
    return dragNode;
  }

  function handleDropTarget(
    event: React.DragEvent,
    targetFolderId: string | null,
  ) {
    event.preventDefault();
    event.stopPropagation();
    const payload = parseDragPayload(event.dataTransfer);
    setDragNode(null);
    setDropTargetId(null);
    if (!canDropInto(payload, targetFolderId) || !payload) return;

    if (payload.kind === "doc") {
      onMoveDocToFolder(payload.id, targetFolderId);
    } else {
      onMoveFolderToParent(payload.id, targetFolderId);
    }
  }

  function buildFolderMenuPayload(folder: DocumentFolderItem): ContextMenuPayload {
    return {
      title: folder.name,
      items: [
        {
          type: "item",
          label: "在此新建文档",
          icon: <FilePlus2 />,
          onSelect: () => onCreateDocInFolder(folder.id),
        },
        {
          type: "item",
          label: "新建子文件夹",
          icon: <FolderPlus />,
          onSelect: () => onCreateFolder(folder.id),
        },
        {
          type: "item",
          label: "重命名",
          icon: <Pencil />,
          onSelect: () => onRenameFolder(folder),
        },
        {
          type: "item",
          label: "移动到…",
          icon: <FolderInput />,
          onSelect: () => onMoveFolderRequest(folder),
        },
        { type: "separator" },
        {
          type: "item",
          label: "删除文件夹",
          icon: <Trash2 />,
          danger: true,
          onSelect: () => onDeleteFolderRequest(folder),
        },
      ],
    };
  }

  function buildDocMenuPayload(doc: DocumentItem): ContextMenuPayload {
    return {
      title: doc.title,
      items: [
        {
          type: "item",
          label: doc.pinned ? "取消置顶" : "置顶文档",
          icon: doc.pinned ? <PinOff /> : <Pin />,
          onSelect: () => onTogglePinDoc(doc),
        },
        {
          type: "item",
          label: "重命名",
          icon: <Pencil />,
          onSelect: () => onRenameDocRequest(doc),
        },
        {
          type: "item",
          label: "移动到…",
          icon: <FolderInput />,
          onSelect: () => onMoveDocRequest(doc),
        },
        {
          type: "item",
          label: "导出 Markdown",
          icon: <Download />,
          onSelect: () => onExportDoc(doc),
        },
        { type: "separator" },
        {
          type: "item",
          label: "删除文档",
          icon: <Trash2 />,
          danger: true,
          onSelect: () => onDeleteDocRequest(doc),
        },
      ],
    };
  }

  const allExpanded = folders.length > 0 && folders.every((f) => expandedIds.has(f.id));
  const showRootDropBar = dragNode !== null && canDropInto(dragNode, null);

  function renderBranch(parentId: string | null, depth: number) {
    const childFolders = childrenByParent.get(parentId) ?? [];
    const childDocs = docsByFolder.get(parentId) ?? [];

    return (
      <Fragment>
        {childFolders.map((folder) => {
          const isExpanded = expandedIds.has(folder.id);
          const isSelected = selectedFolderId === folder.id;
          const isDropValid = dragNode !== null && canDropInto(dragNode, folder.id);
          const isDroppingHere = dropTargetId === folder.id && isDropValid;
          const count = subtreeDocCounts.get(folder.id) ?? 0;

          return (
            <div key={folder.id}>
              <div
                draggable
                onDragStart={(e) => {
                  e.stopPropagation();
                  const payload: DragNodePayload = { kind: "folder", id: folder.id };
                  setDragNode(payload);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData(DND_MIME, JSON.stringify(payload));
                }}
                onDragEnd={() => {
                  setDragNode(null);
                  setDropTargetId(null);
                }}
                onDragOver={(e) => {
                  const payload = parseDragPayload(e.dataTransfer);
                  if (!canDropInto(payload, folder.id)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = "move";
                  if (dropTargetId !== folder.id) setDropTargetId(folder.id);
                }}
                onDragLeave={(e) => {
                  e.stopPropagation();
                  if (dropTargetId === folder.id) setDropTargetId(null);
                }}
                onDrop={(e) => handleDropTarget(e, folder.id)}
                onContextMenu={(e) => {
                  onSelectFolder(folder.id);
                  openContextMenu(e, buildFolderMenuPayload(folder));
                }}
                onClick={() => {
                  onSelectFolder(folder.id);
                  onToggleExpand(folder.id);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectFolder(folder.id);
                    onToggleExpand(folder.id);
                  }
                }}
                style={{ paddingLeft: `${depth * 14 + 8}px` }}
                className={cn(
                  "group flex cursor-pointer items-center gap-1.5 rounded-lg pr-1.5 py-1.5 text-[13px] transition-colors select-none",
                  isDroppingHere
                    ? "bg-[var(--primitive-info-surface)]/55 text-ink ring-1 ring-[var(--accent)]"
                    : isSelected
                      ? "bg-surface-2/85 font-medium text-ink"
                      : "text-ink-soft hover:bg-surface-2/55 hover:text-ink",
                )}
              >
                <span
                  aria-hidden="true"
                  className="grid size-4 shrink-0 place-items-center text-muted"
                >
                  {isExpanded ? (
                    <ChevronDown className="size-3.5" />
                  ) : (
                    <ChevronRight className="size-3.5" />
                  )}
                </span>
                {isExpanded ? (
                  <FolderOpen className="size-3.5 shrink-0 text-[var(--section)]" />
                ) : (
                  <Folder className="size-3.5 shrink-0 text-[var(--section)]/80" />
                )}
                <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                {count > 0 ? (
                  <span className="text-[11px] tabular-nums text-muted">{count}</span>
                ) : null}
                <button
                  type="button"
                  aria-label={`文件夹「${folder.name}」操作`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectFolder(folder.id);
                    const rect = e.currentTarget.getBoundingClientRect();
                    openContextMenuAt(rect.right, rect.bottom + 4, buildFolderMenuPayload(folder));
                  }}
                  className="grid size-6 shrink-0 place-items-center rounded-md text-muted opacity-0 transition-opacity hover:bg-surface hover:text-ink group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <MoreHorizontal className="size-3.5" />
                </button>
              </div>

              {isExpanded ? renderBranch(folder.id, depth + 1) : null}
            </div>
          );
        })}

        {childDocs.map((doc) => {
          const active = doc.id === activeDocId;
          return (
            <div
              key={doc.id}
              draggable
              onDragStart={(e) => {
                e.stopPropagation();
                const payload: DragNodePayload = { kind: "doc", id: doc.id };
                setDragNode(payload);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData(DND_MIME, JSON.stringify(payload));
              }}
              onDragEnd={() => {
                setDragNode(null);
                setDropTargetId(null);
              }}
              onContextMenu={(e) => {
                openContextMenu(e, buildDocMenuPayload(doc));
              }}
              onClick={() => onSelectDoc(doc.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectDoc(doc.id);
                }
              }}
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
              className={cn(
                "group flex cursor-pointer items-center gap-1.5 rounded-lg pr-1.5 py-1.5 text-[13px] transition-colors select-none",
                active
                  ? "bg-surface-2 font-medium text-ink"
                  : "text-ink-soft hover:bg-surface-2/55 hover:text-ink",
              )}
            >
              <span className="size-4 shrink-0" aria-hidden="true" />
              <FileText
                className={cn(
                  "size-3.5 shrink-0",
                  active ? "text-[var(--accent)]" : "text-muted",
                )}
              />
              <span className="min-w-0 flex-1 truncate">{doc.title}</span>
              {doc.pinned ? (
                <Pin className="size-3 shrink-0 text-[var(--accent)]" />
              ) : null}
              <button
                type="button"
                aria-label={`文档「${doc.title}」操作`}
                onClick={(e) => {
                  e.stopPropagation();
                  const rect = e.currentTarget.getBoundingClientRect();
                  openContextMenuAt(rect.right, rect.bottom + 4, buildDocMenuPayload(doc));
                }}
                className="grid size-6 shrink-0 place-items-center rounded-md text-muted opacity-0 transition-opacity hover:bg-surface hover:text-ink group-hover:opacity-100 focus-visible:opacity-100"
              >
                <MoreHorizontal className="size-3.5" />
              </button>
            </div>
          );
        })}
      </Fragment>
    );
  }

  return (
    <div className="surface-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <button
          type="button"
          onClick={() => onSelectFolder(null)}
          title="点选根目录（新建时默认放入根目录）"
          className={cn(
            "text-xs font-medium transition-colors",
            selectedFolderId === null ? "text-ink" : "text-muted hover:text-ink",
          )}
        >
          文档目录（{docs.length}）
        </button>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title={
              selectedFolderId && folderById.has(selectedFolderId)
                ? `在「${folderById.get(selectedFolderId)!.name}」中新建文档`
                : "在根目录新建文档"
            }
            aria-label="在当前目录新建文档"
            onClick={() => onCreateDocInFolder(selectedFolderId)}
            className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <FilePlus2 className="size-3.5" />
          </button>
          <button
            type="button"
            title={
              selectedFolderId && folderById.has(selectedFolderId)
                ? `在「${folderById.get(selectedFolderId)!.name}」中新建子文件夹`
                : "新建顶层文件夹"
            }
            aria-label="新建文件夹"
            onClick={() => onCreateFolder(selectedFolderId)}
            className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <FolderPlus className="size-3.5" />
          </button>
          {folders.length > 0 && !isFiltering ? (
            <button
              type="button"
              title={allExpanded ? "全部折叠" : "全部展开"}
              aria-label={allExpanded ? "全部折叠" : "全部展开"}
              onClick={allExpanded ? onCollapseAll : onExpandAll}
              className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            >
              {allExpanded ? (
                <ChevronsDownUp className="size-3.5" />
              ) : (
                <ChevronsUpDown className="size-3.5" />
              )}
            </button>
          ) : null}
        </div>
      </div>

      {isFiltering ? (
        <div className="max-h-[60vh] divide-y divide-line overflow-y-auto">
          {filteredDocs.length === 0 ? (
            <div className="space-y-2 p-6 text-center text-xs text-muted">
              <p>没有匹配的文档</p>
              <button
                type="button"
                onClick={onResetFilters}
                className="text-[var(--accent)] hover:underline"
              >
                重置筛选条件
              </button>
            </div>
          ) : (
            filteredDocs.map((doc) => {
              const active = doc.id === activeDocId;
              const folderLabel =
                doc.folderId && folderPathMap.has(doc.folderId)
                  ? folderPathMap.get(doc.folderId)!
                  : ROOT_DOC_CATEGORY;
              return (
                <div
                  key={doc.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectDoc(doc.id)}
                  onContextMenu={(e) => {
                    openContextMenu(e, buildDocMenuPayload(doc));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectDoc(doc.id);
                    }
                  }}
                  className={cn(
                    "group cursor-pointer px-3.5 py-2.5 text-left transition-colors",
                    active ? "bg-surface-2" : "hover:bg-surface-2/50",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium text-ink">{doc.title}</p>
                    <div className="flex shrink-0 items-center gap-1">
                      {doc.pinned ? (
                        <Pin className="size-3 text-[var(--accent)]" />
                      ) : null}
                      <button
                        type="button"
                        aria-label={`文档「${doc.title}」操作`}
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          openContextMenuAt(rect.right, rect.bottom + 4, buildDocMenuPayload(doc));
                        }}
                        className="grid size-6 place-items-center rounded-md text-muted opacity-0 transition-opacity hover:bg-surface hover:text-ink group-hover:opacity-100"
                      >
                        <MoreHorizontal className="size-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted">
                    <span className="truncate">{folderLabel}</span>
                    <span className="shrink-0 tabular-nums">
                      {formatRelative(doc.updatedAt)}
                    </span>
                  </div>
                  {doc.tags.length > 0 ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {doc.tags.slice(0, 3).map((t) => (
                        <span
                          key={t}
                          className="rounded border border-line bg-surface px-1.5 py-px text-[10px] text-muted"
                        >
                          #{t}
                        </span>
                      ))}
                      {doc.tags.length > 3 ? (
                        <span className="text-[10px] tabular-nums text-muted">
                          +{doc.tags.length - 3}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div
          onContextMenu={(e) => {
            openContextMenu(e, {
              title: "文档根目录",
              items: [
                {
                  type: "item",
                  label: "在根目录新建文档",
                  icon: <FilePlus2 />,
                  onSelect: () => onCreateDocInFolder(null),
                },
                {
                  type: "item",
                  label: "新建顶层文件夹",
                  icon: <FolderPlus />,
                  onSelect: () => onCreateFolder(null),
                },
              ],
            });
          }}
          onDragOver={(e) => {
            const payload = parseDragPayload(e.dataTransfer);
            if (!canDropInto(payload, null)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            if (dropTargetId !== "root") setDropTargetId("root");
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              if (dropTargetId === "root") setDropTargetId(null);
            }
          }}
          onDrop={(e) => handleDropTarget(e, null)}
          className={cn(
            "max-h-[60vh] space-y-0.5 overflow-y-auto p-1.5 transition-colors",
            dropTargetId === "root" && "bg-[var(--primitive-info-surface)]/25",
          )}
        >
          {showRootDropBar ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = "move";
                if (dropTargetId !== "root") setDropTargetId("root");
              }}
              onDrop={(e) => handleDropTarget(e, null)}
              className={cn(
                "mb-1 rounded-lg border border-dashed px-2.5 py-1.5 text-center text-[11px] transition-colors",
                dropTargetId === "root"
                  ? "border-[var(--accent)] bg-[var(--primitive-info-surface)]/50 font-medium text-ink"
                  : "border-line-strong text-muted",
              )}
            >
              拖放到此处移至根目录（未归类）
            </div>
          ) : null}

          {folders.length === 0 && docs.length === 0 ? (
            <div className="space-y-2 p-6 text-center text-xs text-muted">
              <p>暂无文件夹与文档</p>
              <button
                type="button"
                onClick={() => onCreateFolder(null)}
                className="text-[var(--accent)] hover:underline"
              >
                + 创建第一个文件夹
              </button>
            </div>
          ) : (
            renderBranch(null, 0)
          )}
        </div>
      )}

    </div>
  );
}
