"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  Columns2,
  Copy,
  Download,
  Eye,
  FileText,
  Folder as FolderIcon,
  Hash,
  ListTree,
  PenLine,
  Pin,
  PinOff,
  Plus,
  Save,
  Search,
  Sparkles,
  StickyNote,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { MarkdownContent } from "@/components/markdown-content";
import { Button } from "@/components/ui/button";
import {
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch, jsonBody } from "@/lib/client-api";
import {
  DOC_SLASH_COMMANDS,
  DOC_TEMPLATES,
  applyMarkdownCommand,
  computeDocumentStats,
  extractMarkdownHeadings,
  handleSmartEnter,
  handleSmartTab,
  type DocFormatCommand,
  type DocSlashCommandItem,
  type DocTemplateItem,
  type MarkdownHeading,
} from "@/lib/doc-editor";
import {
  ROOT_DOC_CATEGORY,
  buildFolderPathMap,
  buildFolderSelectOptions,
  computeFolderDeleteImpact,
  getDescendantFolderIds,
  getFolderAncestorIds,
  normalizeFolderName,
} from "@/lib/doc-folders";
import {
  extractImageFilesFromDataTransfer,
  insertMarkdownImagesAtCursor,
  uploadMarkdownImages,
} from "@/lib/markdown-images";
import { cn } from "@/lib/utils";
import { DocEditorToolbar } from "./doc-editor-toolbar";
import { DocFolderTree, type DocSortMode } from "./doc-folder-tree";
import { DocTagInput } from "./doc-tag-input";
import {
  serializeDocument,
  serializeDocumentFolder,
  type DocumentFolderItem,
  type DocumentItem,
} from "./types";

type EditorMode = "edit" | "split" | "preview";

const SLASH_CMD_RE = /(?:^|\s)\/([a-zA-Z0-9\u4e00-\u9fff_-]{0,16})$/;
const EXPANDED_STORAGE_KEY = "anon.docs.expandedFolders";
const ROOT_SELECT_VALUE = "__root__";

type FolderDialogState =
  | { mode: "create"; parentId: string | null }
  | { mode: "rename"; folder: DocumentFolderItem }
  | null;

type MoveDialogState =
  | { kind: "doc"; doc: DocumentItem }
  | { kind: "folder"; folder: DocumentFolderItem }
  | null;

export function DocsWorkspace({
  initialDocs,
  initialFolders = [],
  initialDocId,
}: {
  initialDocs: DocumentItem[];
  initialFolders?: DocumentFolderItem[];
  initialDocId?: string;
}) {
  const router = useRouter();
  const [docs, setDocs] = useState<DocumentItem[]>(initialDocs);
  const [folders, setFolders] = useState<DocumentFolderItem[]>(initialFolders);
  const [activeId, setActiveId] = useState<string | null>(
    () =>
      initialDocId && initialDocs.some((d) => d.id === initialDocId)
        ? initialDocId
        : (initialDocs[0]?.id ?? null),
  );

  const activeDoc = useMemo(
    () => docs.find((d) => d.id === activeId) ?? null,
    [docs, activeId],
  );

  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(
    () => activeDoc?.folderId ?? null,
  );
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    if (!activeDoc?.folderId) return new Set();
    return new Set([
      ...getFolderAncestorIds(activeDoc.folderId, initialFolders),
      activeDoc.folderId,
    ]);
  });
  const expandedHydratedRef = useRef(false);

  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<DocSortMode>("updated");
  const [mode, setMode] = useState<EditorMode>("split");
  const [focusMode, setFocusMode] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(true);

  const [folderDialog, setFolderDialog] = useState<FolderDialogState>(null);
  const [folderNameDraft, setFolderNameDraft] = useState("");
  const [folderBusy, setFolderBusy] = useState(false);

  const [renameDocTarget, setRenameDocTarget] = useState<DocumentItem | null>(null);
  const [renameDocDraft, setRenameDocDraft] = useState("");

  const [moveDialog, setMoveDialog] = useState<MoveDialogState>(null);
  const [moveTargetValue, setMoveTargetValue] = useState<string>(ROOT_SELECT_VALUE);

  const [deleteFolderTarget, setDeleteFolderTarget] = useState<DocumentFolderItem | null>(null);
  const [deleteFolderCascade, setDeleteFolderCascade] = useState(false);

  const [deleteDocTarget, setDeleteDocTarget] = useState<DocumentItem | null>(null);
  const [deletingDoc, setDeletingDoc] = useState(false);

  const [title, setTitle] = useState(activeDoc?.title ?? "");
  const [content, setContent] = useState(activeDoc?.content ?? "");
  const [tags, setTags] = useState<string[]>(activeDoc?.tags ?? []);
  const [saveState, setSaveState] = useState<"idle" | "dirty" | "saving" | "saved">("idle");
  const [creating, setCreating] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [docDragOver, setDocDragOver] = useState(false);

  const [cursorPos, setCursorPos] = useState(0);
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashDismissedPos, setSlashDismissedPos] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const hydratedDocId = useRef<string | null>(activeDoc?.id ?? null);
  const activeIdRef = useRef<string | null>(activeId);
  const editSeqRef = useRef<number>(0);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftRef = useRef({
    docId: activeDoc?.id ?? null,
    title: activeDoc?.title ?? "",
    content: activeDoc?.content ?? "",
    tags: activeDoc?.tags ?? ([] as string[]),
    dirty: false,
  });

  activeIdRef.current = activeId;

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(EXPANDED_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          const validIds = new Set(folders.map((f) => f.id));
          setExpandedIds((prev) => {
            const next = new Set(prev);
            for (const item of parsed) {
              if (typeof item === "string" && validIds.has(item)) {
                next.add(item);
              }
            }
            return next;
          });
        }
      }
    } catch {
      // ignore storage errors
    } finally {
      expandedHydratedRef.current = true;
    }
    // Run once on mount to hydrate saved folder expansion state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!expandedHydratedRef.current) return;
    try {
      window.localStorage.setItem(EXPANDED_STORAGE_KEY, JSON.stringify([...expandedIds]));
    } catch {
      // ignore storage errors
    }
  }, [expandedIds]);

  const expandAncestorsForFolder = useCallback(
    (folderId: string | null | undefined, includeSelf = true, folderList = folders) => {
      if (!folderId) return;
      const ancestors = getFolderAncestorIds(folderId, folderList);
      setExpandedIds((prev) => {
        const next = new Set(prev);
        for (const ancId of ancestors) next.add(ancId);
        if (includeSelf) next.add(folderId);
        return next;
      });
    },
    [folders],
  );

  const markDraftDirty = useCallback(
    (patch: Partial<{ title: string; content: string; tags: string[] }>) => {
      editSeqRef.current += 1;
      draftRef.current = {
        ...draftRef.current,
        ...patch,
        docId: activeIdRef.current,
        dirty: true,
      };
      setSaveState("dirty");
    },
    [],
  );

  useEffect(() => {
    if (!activeDoc) {
      hydratedDocId.current = null;
      draftRef.current = {
        docId: null,
        title: "",
        content: "",
        tags: [],
        dirty: false,
      };
      return;
    }
    if (hydratedDocId.current === activeDoc.id) return;
    hydratedDocId.current = activeDoc.id;
    editSeqRef.current += 1;
    setTitle(activeDoc.title);
    setContent(activeDoc.content);
    setTags(activeDoc.tags);
    setCursorPos(0);
    setSlashDismissedPos(null);
    draftRef.current = {
      docId: activeDoc.id,
      title: activeDoc.title,
      content: activeDoc.content,
      tags: activeDoc.tags,
      dirty: false,
    };
    setSaveState("idle");

    if (activeDoc.folderId) {
      setSelectedFolderId(activeDoc.folderId);
      expandAncestorsForFolder(activeDoc.folderId, true);
    }
  }, [activeDoc, expandAncestorsForFolder]);

  const folderPathMap = useMemo(() => buildFolderPathMap(folders), [folders]);

  const folderSelectOptions = useMemo(
    () =>
      buildFolderSelectOptions(folders).map((opt) => ({
        value: opt.value || ROOT_SELECT_VALUE,
        label: opt.label,
        icon: <FolderIcon className="size-3.5 text-[var(--section)]" />,
      })),
    [folders],
  );

  const moveTargetOptions = useMemo(() => {
    if (!moveDialog) return folderSelectOptions;
    if (moveDialog.kind === "doc") return folderSelectOptions;
    const blocked = getDescendantFolderIds(moveDialog.folder.id, folders);
    return folderSelectOptions.filter(
      (opt) => opt.value === ROOT_SELECT_VALUE || !blocked.has(opt.value),
    );
  }, [folderSelectOptions, folders, moveDialog]);

  const allTagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const doc of docs) {
      for (const t of doc.tags) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "zh-CN"));
  }, [docs]);

  const isFiltering = Boolean(query.trim()) || selectedTags.length > 0;

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = docs.filter((d) => {
      if (selectedTags.length > 0 && !selectedTags.every((t) => d.tags.includes(t))) {
        return false;
      }
      if (!q) return true;
      const folderPath = (d.folderId ? folderPathMap.get(d.folderId) : ROOT_DOC_CATEGORY) ?? "";
      return (
        d.title.toLowerCase().includes(q) ||
        d.content.toLowerCase().includes(q) ||
        folderPath.toLowerCase().includes(q) ||
        d.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      const pinDiff = Number(b.pinned) - Number(a.pinned);
      if (pinDiff !== 0) return pinDiff;
      if (sortBy === "title") return a.title.localeCompare(b.title, "zh-CN");
      if (sortBy === "created") {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [docs, folderPathMap, query, selectedTags, sortBy]);

  const headings = useMemo(() => extractMarkdownHeadings(content), [content]);
  const docStats = useMemo(() => computeDocumentStats(content), [content]);

  const slashMatch = useMemo(() => {
    if (mode === "preview") return null;
    const beforeCursor = content.slice(0, Math.min(cursorPos, content.length));
    const match = SLASH_CMD_RE.exec(beforeCursor);
    if (!match) return null;
    const queryStr = match[1] ?? "";
    const end = beforeCursor.length;
    const start = end - queryStr.length - 1;
    if (slashDismissedPos === start) return null;
    return { start, end, query: queryStr.toLowerCase() };
  }, [content, cursorPos, mode, slashDismissedPos]);

  const slashCommands = useMemo(() => {
    if (!slashMatch) return [];
    const q = slashMatch.query;
    if (!q) return [...DOC_SLASH_COMMANDS];
    return DOC_SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.desc.toLowerCase().includes(q) ||
        cmd.keywords.some((kw) => kw.includes(q)),
    );
  }, [slashMatch]);

  useEffect(() => {
    setSlashIndex(0);
  }, [slashMatch?.start, slashMatch?.query]);

  const deleteFolderImpact = useMemo(() => {
    if (!deleteFolderTarget) return { subfolderCount: 0, docCount: 0 };
    return computeFolderDeleteImpact(deleteFolderTarget.id, folders, docs);
  }, [deleteFolderTarget, docs, folders]);

  const saveCurrent = useCallback(
    async (
      docId: string,
      payload: { title: string; content: string; tags: string[] },
      capturedSeq: number,
      notify = false,
    ) => {
      if (!payload.title.trim()) return;
      if (activeIdRef.current === docId) {
        setSaveState("saving");
      }
      try {
        const updatedRaw = await apiFetch<Parameters<typeof serializeDocument>[0]>(
          `/api/documents/${docId}`,
          {
            method: "PATCH",
            ...jsonBody(payload),
          },
        );
        const updated = serializeDocument(updatedRaw);
        setDocs((prev) => prev.map((d) => (d.id === docId ? updated : d)));
        if (activeIdRef.current === docId && editSeqRef.current === capturedSeq) {
          draftRef.current.dirty = false;
          setSaveState("saved");
          if (notify) toast.success("文档已保存");
        }
      } catch (error) {
        if (activeIdRef.current === docId && editSeqRef.current === capturedSeq) {
          setSaveState("dirty");
        }
        toast.error(error instanceof Error ? error.message : "自动保存失败");
      }
    },
    [],
  );

  const flushPendingDraft = useCallback(
    (notify = false) => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const snap = draftRef.current;
      if (!snap.dirty || !snap.docId) {
        if (notify && snap.docId) toast.success("当前已是最新状态");
        return;
      }
      const seq = editSeqRef.current;
      snap.dirty = false;
      void saveCurrent(
        snap.docId,
        {
          title: snap.title.trim() || "未命名文档",
          content: snap.content,
          tags: snap.tags,
        },
        seq,
        notify,
      );
    },
    [saveCurrent],
  );

  useEffect(() => {
    if (!activeDoc || saveState !== "dirty") return;
    const docId = activeDoc.id;
    const seq = editSeqRef.current;
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void saveCurrent(
        docId,
        {
          title: title.trim() || "未命名文档",
          content,
          tags,
        },
        seq,
      );
    }, 900);
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [activeDoc, content, saveCurrent, saveState, tags, title]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (draftRef.current.dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  function selectDoc(docId: string) {
    if (docId === activeId) return;
    flushPendingDraft();
    setActiveId(docId);
    router.replace(`/memos/docs/${docId}`, { scroll: false });
  }

  async function createDoc(template?: DocTemplateItem, explicitFolderId?: string | null) {
    flushPendingDraft();
    setCreating(true);
    try {
      const tpl = template ?? DOC_TEMPLATES[0]!;
      const rawFolderId =
        explicitFolderId !== undefined ? explicitFolderId : selectedFolderId;
      const validFolderId =
        rawFolderId && folders.some((f) => f.id === rawFolderId) ? rawFolderId : null;

      const createdRaw = await apiFetch<Parameters<typeof serializeDocument>[0]>("/api/documents", {
        method: "POST",
        ...jsonBody({
          title: tpl.defaultTitle,
          folderId: validFolderId,
          content: tpl.content,
          tags: selectedTags,
        }),
      });
      const created = serializeDocument(createdRaw);
      setDocs((prev) => [created, ...prev]);
      hydratedDocId.current = null;
      setActiveId(created.id);
      if (created.folderId) {
        setSelectedFolderId(created.folderId);
        expandAncestorsForFolder(created.folderId, true);
      } else {
        setSelectedFolderId(null);
      }
      router.replace(`/memos/docs/${created.id}`, { scroll: false });
      toast.success(tpl.id === "blank" ? "已新建文档" : `已按「${tpl.label}」新建文档`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "创建失败");
    } finally {
      setCreating(false);
    }
  }

  async function togglePin(targetDoc?: DocumentItem) {
    const doc = targetDoc ?? activeDoc;
    if (!doc) return;
    try {
      const updatedRaw = await apiFetch<Parameters<typeof serializeDocument>[0]>(
        `/api/documents/${doc.id}`,
        {
          method: "PATCH",
          ...jsonBody({ pinned: !doc.pinned }),
        },
      );
      const updated = serializeDocument(updatedRaw);
      setDocs((prev) => prev.map((d) => (d.id === doc.id ? updated : d)));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "操作失败");
    }
  }

  async function executeDeleteDoc(doc: DocumentItem) {
    setDeletingDoc(true);
    try {
      await apiFetch(`/api/documents/${doc.id}`, { method: "DELETE" });
      const remaining = docs.filter((d) => d.id !== doc.id);
      setDocs(remaining);
      if (doc.id === activeId) {
        if (saveTimerRef.current) {
          clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        draftRef.current.dirty = false;
        hydratedDocId.current = null;
        const next = remaining[0]?.id ?? null;
        setActiveId(next);
        router.replace(next ? `/memos/docs/${next}` : "/memos/docs", { scroll: false });
      }
      setDeleteDocTarget(null);
      toast.success("文档已删除");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeletingDoc(false);
    }
  }

  function exportMarkdown(targetDoc?: DocumentItem) {
    const doc = targetDoc ?? activeDoc;
    if (!doc) return;
    const bodyText = doc.id === activeDoc?.id ? content : doc.content;
    const docTitle = doc.id === activeDoc?.id ? title : doc.title;
    const blob = new Blob([bodyText], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(docTitle || "document").replace(/[\\/:*?"<>|]/g, "_")}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function moveDocToFolder(docId: string, targetFolderId: string | null) {
    try {
      const updatedRaw = await apiFetch<Parameters<typeof serializeDocument>[0]>(
        `/api/documents/${docId}`,
        {
          method: "PATCH",
          ...jsonBody({ folderId: targetFolderId }),
        },
      );
      const updated = serializeDocument(updatedRaw);
      setDocs((prev) =>
        prev.map((d) =>
          d.id === docId
            ? {
                ...d,
                folderId: updated.folderId,
                category: updated.category,
                updatedAt: updated.updatedAt,
              }
            : d,
        ),
      );
      if (targetFolderId) {
        expandAncestorsForFolder(targetFolderId, true);
      }
      if (docId === activeId) {
        setSelectedFolderId(targetFolderId);
      }
      const targetName = targetFolderId
        ? (folderPathMap.get(targetFolderId) ?? "目标文件夹")
        : `根目录（${ROOT_DOC_CATEGORY}）`;
      toast.success(`已移动到「${targetName}」`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "移动文档失败");
    }
  }

  async function moveFolderToParent(folderId: string, targetParentId: string | null) {
    try {
      const updatedRaw = await apiFetch<Parameters<typeof serializeDocumentFolder>[0]>(
        `/api/documents/folders/${folderId}`,
        {
          method: "PATCH",
          ...jsonBody({ parentId: targetParentId }),
        },
      );
      const updated = serializeDocumentFolder(updatedRaw);
      const nextFolders = folders.map((f) => (f.id === folderId ? updated : f));
      const nextPathMap = buildFolderPathMap(nextFolders);
      const subtreeIds = getDescendantFolderIds(folderId, nextFolders);
      setFolders(nextFolders);
      setDocs((prev) =>
        prev.map((d) =>
          d.folderId && subtreeIds.has(d.folderId)
            ? {
                ...d,
                category: (nextPathMap.get(d.folderId) ?? ROOT_DOC_CATEGORY).slice(0, 60),
              }
            : d,
        ),
      );
      if (targetParentId) {
        expandAncestorsForFolder(targetParentId, true, nextFolders);
      }
      toast.success(`已移动文件夹「${updated.name}」`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "移动文件夹失败");
    }
  }

  async function handleFolderDialogSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!folderDialog) return;
    const normalized = normalizeFolderName(folderNameDraft);
    if (!normalized) {
      toast.error("请输入文件夹名称");
      return;
    }

    setFolderBusy(true);
    try {
      if (folderDialog.mode === "create") {
        const createdRaw = await apiFetch<Parameters<typeof serializeDocumentFolder>[0]>(
          "/api/documents/folders",
          {
            method: "POST",
            ...jsonBody({
              name: normalized,
              parentId: folderDialog.parentId,
            }),
          },
        );
        const created = serializeDocumentFolder(createdRaw);
        const nextFolders = [...folders, created];
        setFolders(nextFolders);
        setSelectedFolderId(created.id);
        expandAncestorsForFolder(created.id, true, nextFolders);
        setFolderDialog(null);
        setFolderNameDraft("");
        toast.success(`已创建文件夹「${created.name}」`);
      } else {
        const target = folderDialog.folder;
        if (normalized === target.name) {
          setFolderDialog(null);
          return;
        }
        const updatedRaw = await apiFetch<Parameters<typeof serializeDocumentFolder>[0]>(
          `/api/documents/folders/${target.id}`,
          {
            method: "PATCH",
            ...jsonBody({ name: normalized }),
          },
        );
        const updated = serializeDocumentFolder(updatedRaw);
        const nextFolders = folders.map((f) => (f.id === target.id ? updated : f));
        const nextPathMap = buildFolderPathMap(nextFolders);
        const subtreeIds = getDescendantFolderIds(target.id, nextFolders);
        setFolders(nextFolders);
        setDocs((prev) =>
          prev.map((d) =>
            d.folderId && subtreeIds.has(d.folderId)
              ? {
                  ...d,
                  category: (nextPathMap.get(d.folderId) ?? ROOT_DOC_CATEGORY).slice(0, 60),
                }
              : d,
          ),
        );
        setFolderDialog(null);
        setFolderNameDraft("");
        toast.success(`已重命名为「${updated.name}」`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "文件夹操作失败");
    } finally {
      setFolderBusy(false);
    }
  }

  async function handleRenameDocSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!renameDocTarget) return;
    const nextTitle = renameDocDraft.trim();
    if (!nextTitle) {
      toast.error("文档标题不能为空");
      return;
    }

    setFolderBusy(true);
    try {
      const updatedRaw = await apiFetch<Parameters<typeof serializeDocument>[0]>(
        `/api/documents/${renameDocTarget.id}`,
        {
          method: "PATCH",
          ...jsonBody({ title: nextTitle }),
        },
      );
      const updated = serializeDocument(updatedRaw);
      setDocs((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      if (updated.id === activeId) {
        setTitle(updated.title);
        draftRef.current.title = updated.title;
      }
      setRenameDocTarget(null);
      setRenameDocDraft("");
      toast.success("已更新文档标题");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "重命名失败");
    } finally {
      setFolderBusy(false);
    }
  }

  async function handleMoveDialogSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!moveDialog) return;
    const targetFolderId = moveTargetValue === ROOT_SELECT_VALUE ? null : moveTargetValue;
    setFolderBusy(true);
    try {
      if (moveDialog.kind === "doc") {
        await moveDocToFolder(moveDialog.doc.id, targetFolderId);
      } else {
        await moveFolderToParent(moveDialog.folder.id, targetFolderId);
      }
      setMoveDialog(null);
    } finally {
      setFolderBusy(false);
    }
  }

  async function executeDeleteFolder() {
    if (!deleteFolderTarget) return;
    const target = deleteFolderTarget;
    const modeChoice: "move_up" | "cascade" = deleteFolderCascade ? "cascade" : "move_up";
    setFolderBusy(true);
    try {
      const res = await apiFetch<{
        deleted: true;
        mode: "move_up" | "cascade";
        movedDocs: number;
        movedFolders: number;
        deletedDocs: number;
        deletedFolders: number;
      }>(`/api/documents/folders/${target.id}`, {
        method: "DELETE",
        ...jsonBody({ mode: modeChoice }),
      });

      const refreshedFoldersRaw = await apiFetch<Parameters<typeof serializeDocumentFolder>[0][]>(
        "/api/documents/folders",
      );
      const nextFolders = refreshedFoldersRaw.map(serializeDocumentFolder);
      const nextPathMap = buildFolderPathMap(nextFolders);

      if (modeChoice === "cascade") {
        const subtreeIds = getDescendantFolderIds(target.id, folders);
        const remainingDocs = docs.filter(
          (d) => !(d.folderId && subtreeIds.has(d.folderId)),
        );
        setFolders(nextFolders);
        setDocs(remainingDocs);
        setExpandedIds((prev) => {
          const next = new Set(prev);
          for (const id of subtreeIds) next.delete(id);
          return next;
        });
        if (selectedFolderId && subtreeIds.has(selectedFolderId)) {
          setSelectedFolderId(target.parentId);
        }
        if (activeDoc && activeDoc.folderId && subtreeIds.has(activeDoc.folderId)) {
          if (saveTimerRef.current) {
            clearTimeout(saveTimerRef.current);
            saveTimerRef.current = null;
          }
          draftRef.current.dirty = false;
          hydratedDocId.current = null;
          const nextDocId = remainingDocs[0]?.id ?? null;
          setActiveId(nextDocId);
          router.replace(nextDocId ? `/memos/docs/${nextDocId}` : "/memos/docs", {
            scroll: false,
          });
        }
        toast.success(`已删除文件夹及其中的 ${res.deletedDocs} 篇文档`);
      } else {
        const oldById = new Map(folders.map((f) => [f.id, f]));
        const nextById = new Map(nextFolders.map((f) => [f.id, f]));
        setFolders(nextFolders);
        setDocs((prev) =>
          prev.map((d) => {
            if (d.folderId === target.id) {
              const movedToId =
                target.parentId && nextById.has(target.parentId) ? target.parentId : null;
              return {
                ...d,
                folderId: movedToId,
                category: movedToId
                  ? (nextPathMap.get(movedToId) ?? ROOT_DOC_CATEGORY).slice(0, 60)
                  : ROOT_DOC_CATEGORY,
              };
            }
            if (d.folderId && oldById.has(d.folderId)) {
              return {
                ...d,
                category: (nextPathMap.get(d.folderId) ?? ROOT_DOC_CATEGORY).slice(0, 60),
              };
            }
            return d;
          }),
        );
        setExpandedIds((prev) => {
          const next = new Set(prev);
          next.delete(target.id);
          if (target.parentId) next.add(target.parentId);
          return next;
        });
        if (selectedFolderId === target.id) {
          setSelectedFolderId(target.parentId);
        }
        toast.success(
          res.movedDocs > 0 || res.movedFolders > 0
            ? `已删除文件夹「${target.name}」，内部内容已安全移至${target.parentId ? "上级目录" : "根目录"}`
            : `已删除文件夹「${target.name}」`,
        );
      }
      setDeleteFolderTarget(null);
      setDeleteFolderCascade(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除文件夹失败");
    } finally {
      setFolderBusy(false);
    }
  }

  async function insertUploadedImages(files: File[]) {
    if (!activeDoc) return;
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return;

    const el = textareaRef.current;
    const selStart = el?.selectionStart ?? content.length;
    const selEnd = el?.selectionEnd ?? content.length;

    setUploadingImage(true);
    try {
      const uploaded = await uploadMarkdownImages(images, "document", activeDoc.id);
      if (uploaded.length === 0) return;
      const { nextValue, nextCursor } = insertMarkdownImagesAtCursor(
        content,
        selStart,
        selEnd,
        uploaded,
      );
      setContent(nextValue);
      setCursorPos(nextCursor);
      markDraftDirty({ content: nextValue });
      toast.success(`已插入 ${uploaded.length} 张图片`);
      window.requestAnimationFrame(() => {
        const target = textareaRef.current;
        if (target) {
          target.focus();
          target.setSelectionRange(nextCursor, nextCursor);
        }
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "图片上传失败");
    } finally {
      setUploadingImage(false);
    }
  }

  function applyEditResult(nextValue: string, selectionStart: number, selectionEnd: number) {
    setContent(nextValue);
    setCursorPos(selectionEnd);
    markDraftDirty({ content: nextValue });
    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(selectionStart, selectionEnd);
    });
  }

  function runEditorCommand(command: DocFormatCommand) {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? content.length;
    const end = el?.selectionEnd ?? content.length;
    const res = applyMarkdownCommand(content, start, end, command);
    applyEditResult(res.nextValue, res.selectionStart, res.selectionEnd);
  }

  function runSlashCommand(cmd: DocSlashCommandItem) {
    if (!slashMatch) return;
    const stripped = `${content.slice(0, slashMatch.start)}${content.slice(slashMatch.end)}`;
    if (cmd.id === "image") {
      applyEditResult(stripped, slashMatch.start, slashMatch.start);
      fileInputRef.current?.click();
      return;
    }
    const res = applyMarkdownCommand(stripped, slashMatch.start, slashMatch.start, cmd.id);
    applyEditResult(res.nextValue, res.selectionStart, res.selectionEnd);
  }

  function jumpToHeading(heading: MarkdownHeading) {
    if (mode !== "edit") {
      document
        .getElementById(`doc-preview-L${heading.lineNumber}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    if (mode !== "preview") {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(heading.charOffset, heading.charOffset);
        const approxTop = Math.max(0, (heading.lineNumber - 3) * 22);
        el.scrollTo({ top: approxTop, behavior: "smooth" });
      }
    }
  }

  function toggleFilterTag(tag: string) {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  }

  return (
    <div data-section="memos" className="fade-up space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="display text-3xl leading-[1.1] sm:text-[2.5rem]">轻量长文档</h1>
          <p className="mt-2 text-sm text-muted">
            以多级文件夹与标签构建个人知识库，支持大纲导航、斜杠块命令、自动保存与 Markdown 导出。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            variant="segmented"
            size="md"
            value="docs"
            onValueChange={(val) => {
              if (val === "stream") router.push("/memos");
            }}
          >
            <TabsList>
              <TabsTrigger value="stream">
                <StickyNote /> 闪念流
              </TabsTrigger>
              <TabsTrigger value="docs">
                <FileText /> 长文档
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="inline-flex items-center">
            <Button
              size="sm"
              variant="accent"
              loading={creating}
              onClick={() => void createDoc()}
              className="rounded-r-none"
            >
              <Plus className="size-3.5" /> 新建文档
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="accent"
                  disabled={creating}
                  aria-label="选择模板新建文档"
                  className="rounded-l-none border-l border-white/25 px-2"
                >
                  <ChevronDown className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                {DOC_TEMPLATES.map((tpl) => (
                  <DropdownMenuItem
                    key={tpl.id}
                    onSelect={() => void createDoc(tpl)}
                    className="flex flex-col items-start gap-0.5 py-2"
                  >
                    <span className="flex items-center gap-1.5 text-xs font-medium text-ink">
                      <Sparkles className="size-3 text-[var(--accent)]" />
                      {tpl.label}
                    </span>
                    <span className="text-[11px] text-muted">{tpl.desc}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <div className={cn("grid gap-6", focusMode ? "grid-cols-1" : "lg:grid-cols-[290px_1fr]")}>
        {!focusMode ? (
          <aside className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-3.5 -translate-y-1/2 text-muted" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索文档"
                  className="h-9 pl-8"
                />
              </div>
              <Select
                value={sortBy}
                onChange={(v) => setSortBy(v as DocSortMode)}
                size="sm"
                className="w-[104px]"
                aria-label="文档排序方式"
                options={[
                  { value: "updated", label: "最近更新" },
                  { value: "created", label: "最近创建" },
                  { value: "title", label: "按标题" },
                ]}
              />
            </div>

            {allTagCounts.length > 0 ? (
              <div className="surface-card space-y-2 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1 font-medium text-muted">
                    <Hash className="size-3" />
                    标签筛选
                  </span>
                  {selectedTags.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setSelectedTags([])}
                      className="text-[11px] text-[var(--accent)] hover:underline"
                    >
                      清空（{selectedTags.length}）
                    </button>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {allTagCounts.map(({ tag, count }) => {
                    const active = selectedTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleFilterTag(tag)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] tabular-nums transition-colors",
                          active
                            ? "border-[color-mix(in_srgb,var(--section)_50%,transparent)] bg-[color-mix(in_srgb,var(--section)_16%,transparent)] font-medium text-[var(--section)]"
                            : "border-line bg-surface-2/40 text-muted hover:border-line-strong hover:text-ink",
                        )}
                      >
                        <span>#{tag}</span>
                        <span className="opacity-70">{count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <DocFolderTree
              folders={folders}
              docs={docs}
              filteredDocs={filteredDocs}
              isFiltering={isFiltering}
              sortBy={sortBy}
              activeDocId={activeDoc?.id ?? null}
              selectedFolderId={selectedFolderId}
              expandedIds={expandedIds}
              onSelectFolder={setSelectedFolderId}
              onToggleExpand={(folderId) => {
                setExpandedIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(folderId)) next.delete(folderId);
                  else next.add(folderId);
                  return next;
                });
              }}
              onExpandAll={() => setExpandedIds(new Set(folders.map((f) => f.id)))}
              onCollapseAll={() => setExpandedIds(new Set())}
              onSelectDoc={selectDoc}
              onCreateDocInFolder={(folderId) => void createDoc(undefined, folderId)}
              onCreateFolder={(parentId) => {
                setFolderNameDraft("");
                setFolderDialog({ mode: "create", parentId });
              }}
              onRenameFolder={(folder) => {
                setFolderNameDraft(folder.name);
                setFolderDialog({ mode: "rename", folder });
              }}
              onMoveFolderRequest={(folder) => {
                setMoveTargetValue(folder.parentId ?? ROOT_SELECT_VALUE);
                setMoveDialog({ kind: "folder", folder });
              }}
              onDeleteFolderRequest={(folder) => {
                setDeleteFolderCascade(false);
                setDeleteFolderTarget(folder);
              }}
              onRenameDocRequest={(doc) => {
                setRenameDocDraft(doc.title);
                setRenameDocTarget(doc);
              }}
              onMoveDocRequest={(doc) => {
                setMoveTargetValue(doc.folderId ?? ROOT_SELECT_VALUE);
                setMoveDialog({ kind: "doc", doc });
              }}
              onTogglePinDoc={(doc) => void togglePin(doc)}
              onExportDoc={(doc) => exportMarkdown(doc)}
              onDeleteDocRequest={(doc) => setDeleteDocTarget(doc)}
              onMoveDocToFolder={(docId, targetFolderId) =>
                void moveDocToFolder(docId, targetFolderId)
              }
              onMoveFolderToParent={(folderId, targetParentId) =>
                void moveFolderToParent(folderId, targetParentId)
              }
              onResetFilters={() => {
                setSelectedTags([]);
                setQuery("");
              }}
            />
          </aside>
        ) : null}

        <div className="min-w-0">
          {!activeDoc ? (
            <EmptyState
              icon={<FileText className="size-8" />}
              title="还没有长文档"
              description="把体系化的思考、底层逻辑和阶段复盘整理成干净的 Markdown 文档。"
              action={
                <Button size="sm" variant="accent" onClick={() => void createDoc()}>
                  <Plus className="size-3.5" /> 创建第一篇文档
                </Button>
              }
            />
          ) : (
            <div className="surface-card flex min-h-[680px] flex-col overflow-hidden">
              {/* Header: Title, Folder path selector, Save state, Mode switcher, Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
                  <Input
                    value={title}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTitle(val);
                      markDraftDirty({ title: val });
                    }}
                    className="h-9 max-w-md font-semibold"
                    placeholder="文档标题"
                  />
                  <Select
                    value={
                      activeDoc.folderId && folders.some((f) => f.id === activeDoc.folderId)
                        ? activeDoc.folderId
                        : ROOT_SELECT_VALUE
                    }
                    onChange={(val) => {
                      const nextFolderId = val === ROOT_SELECT_VALUE ? null : val;
                      if (nextFolderId !== activeDoc.folderId) {
                        void moveDocToFolder(activeDoc.id, nextFolderId);
                      }
                    }}
                    size="sm"
                    className="w-[196px]"
                    triggerClassName="w-full"
                    aria-label="所属文件夹"
                    options={folderSelectOptions}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs text-muted">
                    {saveState === "saving"
                      ? "保存中…"
                      : saveState === "dirty"
                        ? "未保存"
                        : saveState === "saved"
                          ? "已保存"
                          : ""}
                  </span>

                  <div
                    data-surface="well"
                    className="inline-flex rounded-[var(--primitive-radius-control)] p-0.5"
                  >
                    {(
                      [
                        ["edit", PenLine, "编辑"],
                        ["split", Columns2, "分栏"],
                        ["preview", Eye, "预览"],
                      ] as const
                    ).map(([key, Icon, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setMode(key)}
                        data-surface={mode === key ? "control" : undefined}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-[var(--primitive-radius-item)] px-2.5 py-1 text-xs",
                          mode === key ? "font-medium text-ink" : "text-muted hover:text-ink",
                        )}
                      >
                        <Icon className="size-3.5" />
                        <span className="hidden sm:inline">{label}</span>
                      </button>
                    ))}
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      e.target.value = "";
                      if (files.length > 0) void insertUploadedImages(files);
                    }}
                  />
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="outline"
                    onClick={() => void togglePin()}
                    aria-label={activeDoc.pinned ? "取消置顶" : "置顶文档"}
                    title={activeDoc.pinned ? "取消置顶" : "置顶文档"}
                  >
                    {activeDoc.pinned ? (
                      <PinOff className="size-3.5" />
                    ) : (
                      <Pin className="size-3.5" />
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="outline"
                    onClick={() => exportMarkdown()}
                    aria-label="导出 Markdown"
                    title="导出 Markdown (.md)"
                  >
                    <Download className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    className="text-[var(--apple-red)]"
                    onClick={() => setDeleteDocTarget(activeDoc)}
                    aria-label="删除文档"
                    title="删除文档"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>

              {/* Tag capsule selector */}
              <div className="border-b border-line">
                <DocTagInput
                  tags={tags}
                  allTagCounts={allTagCounts}
                  onChange={(nextTags) => {
                    setTags(nextTags);
                    markDraftDirty({ tags: nextTags });
                  }}
                />
              </div>

              {/* Professional Formatting Toolbar */}
              <DocEditorToolbar
                mode={mode}
                uploadingImage={uploadingImage}
                outlineOpen={outlineOpen}
                headingCount={headings.length}
                focusMode={focusMode}
                onCommand={runEditorCommand}
                onPickImage={() => fileInputRef.current?.click()}
                onToggleOutline={() => setOutlineOpen((v) => !v)}
                onToggleFocusMode={() => setFocusMode((v) => !v)}
              />

              {/* Main Workspace: Editor / Preview + Optional TOC Outline */}
              <div className="relative flex min-h-[540px] flex-1">
                <div
                  className={cn(
                    "relative grid min-w-0 flex-1 divide-y divide-line lg:divide-x lg:divide-y-0",
                    mode === "split" ? "lg:grid-cols-2" : "grid-cols-1",
                  )}
                >
                  {mode !== "preview" ? (
                    <div className="relative flex min-h-[540px] flex-col">
                      <textarea
                        ref={textareaRef}
                        value={content}
                        onChange={(e) => {
                          const val = e.target.value;
                          setContent(val);
                          setCursorPos(e.target.selectionStart ?? val.length);
                          setSlashDismissedPos(null);
                          markDraftDirty({ content: val });
                        }}
                        onClick={(e) =>
                          setCursorPos(e.currentTarget.selectionStart ?? content.length)
                        }
                        onKeyUp={(e) =>
                          setCursorPos(e.currentTarget.selectionStart ?? content.length)
                        }
                        onSelect={(e) =>
                          setCursorPos(e.currentTarget.selectionStart ?? content.length)
                        }
                        onKeyDown={(e) => {
                          if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
                            const key = e.key.toLowerCase();
                            if (key === "s") {
                              e.preventDefault();
                              flushPendingDraft(true);
                              return;
                            }
                            if (key === "b") {
                              e.preventDefault();
                              runEditorCommand("bold");
                              return;
                            }
                            if (key === "i") {
                              e.preventDefault();
                              runEditorCommand("italic");
                              return;
                            }
                            if (key === "k") {
                              e.preventDefault();
                              runEditorCommand("link");
                              return;
                            }
                            if (key === "e") {
                              e.preventDefault();
                              runEditorCommand("inlineCode");
                              return;
                            }
                          }

                          if (slashMatch && slashCommands.length > 0) {
                            if (e.key === "ArrowDown") {
                              e.preventDefault();
                              setSlashIndex((prev) => (prev + 1) % slashCommands.length);
                              return;
                            }
                            if (e.key === "ArrowUp") {
                              e.preventDefault();
                              setSlashIndex(
                                (prev) => (prev - 1 + slashCommands.length) % slashCommands.length,
                              );
                              return;
                            }
                            if (e.key === "Enter" || e.key === "Tab") {
                              const chosen = slashCommands[slashIndex];
                              if (chosen) {
                                e.preventDefault();
                                runSlashCommand(chosen);
                                return;
                              }
                            }
                            if (e.key === "Escape") {
                              e.preventDefault();
                              setSlashDismissedPos(slashMatch.start);
                              return;
                            }
                          }

                          const start = e.currentTarget.selectionStart ?? content.length;
                          const end = e.currentTarget.selectionEnd ?? content.length;

                          if (e.key === "Tab") {
                            e.preventDefault();
                            const res = handleSmartTab(content, start, end, e.shiftKey);
                            applyEditResult(res.nextValue, res.selectionStart, res.selectionEnd);
                            return;
                          }

                          if (
                            e.key === "Enter" &&
                            !e.metaKey &&
                            !e.ctrlKey &&
                            !e.shiftKey &&
                            !e.altKey
                          ) {
                            const res = handleSmartEnter(content, start, end);
                            if (res) {
                              e.preventDefault();
                              applyEditResult(res.nextValue, res.selectionStart, res.selectionEnd);
                            }
                          }
                        }}
                        onPaste={(e) => {
                          const files = extractImageFilesFromDataTransfer(e.clipboardData);
                          if (files.length > 0) {
                            e.preventDefault();
                            void insertUploadedImages(files);
                          }
                        }}
                        onDragOver={(e) => {
                          if (Array.from(e.dataTransfer.types ?? []).includes("Files")) {
                            e.preventDefault();
                            if (!docDragOver) setDocDragOver(true);
                          }
                        }}
                        onDragLeave={() => {
                          if (docDragOver) setDocDragOver(false);
                        }}
                        onDrop={(e) => {
                          const files = extractImageFilesFromDataTransfer(e.dataTransfer);
                          setDocDragOver(false);
                          if (files.length > 0) {
                            e.preventDefault();
                            void insertUploadedImages(files);
                          }
                        }}
                        placeholder="开始使用 Markdown 写作（输入 / 唤起快捷块命令，支持 Tab 缩进、粘贴截图或拖拽图片）…"
                        className={cn(
                          "min-h-[540px] w-full flex-1 resize-none bg-transparent p-5 font-mono text-sm leading-relaxed text-ink outline-none transition-colors",
                          docDragOver &&
                            "bg-[var(--primitive-info-surface)]/25 ring-2 ring-inset ring-[var(--accent)]",
                        )}
                      />

                      {slashMatch && slashCommands.length > 0 ? (
                        <div className="material-popover absolute bottom-3 left-4 z-30 w-72 max-w-[90%] overflow-hidden rounded-xl border border-line bg-surface p-1.5 shadow-xl">
                          <div className="flex items-center justify-between px-2.5 py-1 text-[11px] text-muted">
                            <span>快捷插入模块</span>
                            <span>↑↓ · Enter 插入 · Esc 关闭</span>
                          </div>
                          <div className="max-h-64 overflow-y-auto">
                            {slashCommands.map((cmd, idx) => (
                              <button
                                key={cmd.id}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  runSlashCommand(cmd);
                                }}
                                className={cn(
                                  "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition-colors",
                                  idx === slashIndex
                                    ? "bg-surface-2 text-ink"
                                    : "text-ink-soft hover:bg-surface-2/60",
                                )}
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-medium">{cmd.label}</p>
                                  <p className="truncate text-[11px] text-muted">{cmd.desc}</p>
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {mode !== "edit" ? (
                    <div className="markdown max-h-[72vh] min-h-[540px] overflow-y-auto p-5">
                      {content.trim() ? (
                        <MarkdownContent content={content} headingIdPrefix="doc-preview" />
                      ) : (
                        <p className="text-sm text-muted">暂无正文内容</p>
                      )}
                    </div>
                  ) : null}
                </div>

                {outlineOpen ? (
                  <aside className="hidden w-56 shrink-0 flex-col border-l border-line bg-surface-2/25 p-3 xl:flex">
                    <div className="mb-2 flex items-center justify-between px-1 text-xs font-semibold text-ink-soft">
                      <span className="inline-flex items-center gap-1.5">
                        <ListTree className="size-3.5 text-muted" />
                        文档大纲
                      </span>
                      <span className="text-[11px] tabular-nums text-muted">
                        {headings.length}
                      </span>
                    </div>

                    {headings.length === 0 ? (
                      <p className="px-1 py-4 text-[11px] leading-relaxed text-muted">
                        使用 <code className="rounded bg-surface-2 px-1">#</code>、
                        <code className="rounded bg-surface-2 px-1">##</code> 或{" "}
                        <code className="rounded bg-surface-2 px-1">###</code> 自动生成章节目录
                      </p>
                    ) : (
                      <nav className="max-h-[64vh] flex-1 space-y-0.5 overflow-y-auto pr-0.5">
                        {headings.map((h) => (
                          <button
                            key={`${h.lineNumber}-${h.charOffset}`}
                            type="button"
                            onClick={() => jumpToHeading(h)}
                            title={h.text}
                            className={cn(
                              "block w-full truncate rounded-md py-1 pr-2 text-left text-xs transition-colors hover:bg-surface-2 hover:text-ink",
                              h.level === 1
                                ? "pl-2 font-medium text-ink"
                                : h.level === 2
                                  ? "pl-4 text-ink-soft"
                                  : "pl-6 text-[11px] text-muted",
                            )}
                          >
                            {h.text}
                          </button>
                        ))}
                      </nav>
                    )}
                  </aside>
                ) : null}
              </div>

              {/* Bottom Status Bar */}
              <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-2/30 px-4 py-2 text-xs text-muted">
                <div className="flex flex-wrap items-center gap-3 tabular-nums">
                  <span>{docStats.words} 字词</span>
                  <span>{docStats.lines} 行</span>
                  <span>
                    {docStats.readingMinutes > 0
                      ? `预计阅读 ${docStats.readingMinutes} 分钟`
                      : "空白文档"}
                  </span>
                  <span className="hidden text-[11px] text-muted/80 md:inline">
                    输入 / 插入块 · Tab 缩进 · ⌘/Ctrl+S 立即保存
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => {
                      void navigator.clipboard.writeText(content);
                      toast.success("已复制全文 Markdown");
                    }}
                  >
                    <Copy className="size-3" />
                    复制全文
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={saveState === "dirty" ? "accent" : "outline"}
                    disabled={saveState !== "dirty"}
                    className="h-7 px-2.5 text-xs"
                    onClick={() => flushPendingDraft(true)}
                  >
                    <Save className="size-3" />
                    立即保存
                  </Button>
                </div>
              </footer>
            </div>
          )}
        </div>
      </div>

      {/* Delete Document Confirm */}
      <ConfirmDialog
        open={Boolean(deleteDocTarget)}
        onOpenChange={(open) => {
          if (!open && !deletingDoc) setDeleteDocTarget(null);
        }}
        onConfirm={() => deleteDocTarget && void executeDeleteDoc(deleteDocTarget)}
        loading={deletingDoc}
        title={`删除文档「${deleteDocTarget?.title ?? ""}」？`}
        description="删除后无法恢复。"
      />

      {/* Create / Rename Folder Dialog */}
      <Dialog
        open={Boolean(folderDialog)}
        onOpenChange={(open) => {
          if (!open && !folderBusy) {
            setFolderDialog(null);
            setFolderNameDraft("");
          }
        }}
      >
        <DialogContent
          className="max-w-sm"
          title={folderDialog?.mode === "rename" ? "重命名文件夹" : "新建文件夹"}
          description={
            folderDialog?.mode === "create"
              ? `所属目录：${
                  folderDialog.parentId
                    ? (folderPathMap.get(folderDialog.parentId) ?? "未知目录")
                    : `根目录（${ROOT_DOC_CATEGORY}）`
                }`
              : folderDialog?.mode === "rename"
                ? `当前路径：${folderPathMap.get(folderDialog.folder.id) ?? folderDialog.folder.name}`
                : undefined
          }
        >
          <form onSubmit={handleFolderDialogSubmit} className="space-y-4">
            <Input
              autoFocus
              value={folderNameDraft}
              onChange={(e) => setFolderNameDraft(e.target.value)}
              maxLength={48}
              placeholder="输入文件夹名称（不支持 / 或 \\）…"
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={folderBusy}
                onClick={() => {
                  setFolderDialog(null);
                  setFolderNameDraft("");
                }}
              >
                取消
              </Button>
              <Button
                type="submit"
                variant="accent"
                size="sm"
                loading={folderBusy}
                disabled={!normalizeFolderName(folderNameDraft)}
              >
                {folderDialog?.mode === "rename" ? "保存名称" : "创建文件夹"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Rename Document Dialog */}
      <Dialog
        open={Boolean(renameDocTarget)}
        onOpenChange={(open) => {
          if (!open && !folderBusy) {
            setRenameDocTarget(null);
            setRenameDocDraft("");
          }
        }}
      >
        <DialogContent className="max-w-sm" title="重命名文档">
          <form onSubmit={handleRenameDocSubmit} className="space-y-4">
            <Input
              autoFocus
              value={renameDocDraft}
              onChange={(e) => setRenameDocDraft(e.target.value)}
              maxLength={300}
              placeholder="输入文档标题…"
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={folderBusy}
                onClick={() => {
                  setRenameDocTarget(null);
                  setRenameDocDraft("");
                }}
              >
                取消
              </Button>
              <Button
                type="submit"
                variant="accent"
                size="sm"
                loading={folderBusy}
                disabled={!renameDocDraft.trim()}
              >
                保存标题
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Move Document / Folder Dialog */}
      <Dialog
        open={Boolean(moveDialog)}
        onOpenChange={(open) => {
          if (!open && !folderBusy) setMoveDialog(null);
        }}
      >
        <DialogContent
          className="max-w-sm"
          title={moveDialog?.kind === "folder" ? "移动文件夹" : "移动文档"}
          description={
            moveDialog?.kind === "folder"
              ? `选择文件夹「${moveDialog.folder.name}」的新上级目录`
              : moveDialog?.kind === "doc"
                ? `选择文档「${moveDialog.doc.title}」要归属的文件夹`
                : undefined
          }
        >
          <form onSubmit={handleMoveDialogSubmit} className="space-y-4">
            <Select
              className="w-full"
              triggerClassName="w-full"
              value={moveTargetValue}
              onChange={(val) => setMoveTargetValue(val)}
              options={moveTargetOptions}
              aria-label="目标文件夹"
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={folderBusy}
                onClick={() => setMoveDialog(null)}
              >
                取消
              </Button>
              <Button type="submit" variant="accent" size="sm" loading={folderBusy}>
                确认移动
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Folder Dialog */}
      <Dialog
        open={Boolean(deleteFolderTarget)}
        onOpenChange={(open) => {
          if (!open && !folderBusy) {
            setDeleteFolderTarget(null);
            setDeleteFolderCascade(false);
          }
        }}
      >
        <DialogContent
          className="max-w-md"
          title={`删除文件夹「${deleteFolderTarget?.name ?? ""}」？`}
          description={
            deleteFolderImpact.subfolderCount === 0 && deleteFolderImpact.docCount === 0
              ? "这是一个空文件夹，删除后不会影响任何文档。"
              : `该文件夹下包含 ${deleteFolderImpact.subfolderCount} 个子文件夹与 ${deleteFolderImpact.docCount} 篇文档。默认仅移除此文件夹，并将其内部内容安全移至${deleteFolderTarget?.parentId ? "上级目录" : "根目录"}。`
          }
        >
          {deleteFolderImpact.subfolderCount > 0 || deleteFolderImpact.docCount > 0 ? (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line bg-surface-2/40 p-3 text-xs leading-relaxed">
              <input
                type="checkbox"
                checked={deleteFolderCascade}
                onChange={(e) => setDeleteFolderCascade(e.target.checked)}
                className="mt-0.5 size-4 shrink-0 accent-[var(--apple-red)]"
              />
              <span
                className={cn(
                  deleteFolderCascade ? "font-medium text-[var(--apple-red)]" : "text-ink-soft",
                )}
              >
                连同内部所有子文件夹和文档一起彻底删除（含图片附件，不可恢复）
              </span>
            </label>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={folderBusy}
              onClick={() => {
                setDeleteFolderTarget(null);
                setDeleteFolderCascade(false);
              }}
            >
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              variant={
                deleteFolderCascade ||
                (deleteFolderImpact.subfolderCount === 0 && deleteFolderImpact.docCount === 0)
                  ? "danger"
                  : "accent"
              }
              loading={folderBusy}
              onClick={() => void executeDeleteFolder()}
            >
              {deleteFolderCascade
                ? "彻底删除（含文档）"
                : deleteFolderImpact.subfolderCount > 0 || deleteFolderImpact.docCount > 0
                  ? "仅删文件夹并移出内容"
                  : "确认删除"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
