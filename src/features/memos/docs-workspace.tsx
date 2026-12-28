"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Check,
  Columns2,
  Download,
  Eye,
  FileText,
  FolderCog,
  ImagePlus,
  Pencil,
  PenLine,
  Pin,
  PinOff,
  Plus,
  Search,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch, jsonBody } from "@/lib/client-api";
import {
  DEFAULT_DOC_CATEGORIES,
  FALLBACK_DOC_CATEGORY,
  normalizeDocCategoryName,
  resolveFallbackDocCategory,
} from "@/lib/doc-categories";
import { Button } from "@/components/ui/button";
import {
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn, formatRelative } from "@/lib/utils";
import { serializeDocument, uploadImageFile, type DocumentItem } from "./types";

type EditorMode = "edit" | "split" | "preview";

export function DocsWorkspace({
  initialDocs,
  initialDocId,
  initialCategories = [...DEFAULT_DOC_CATEGORIES],
}: {
  initialDocs: DocumentItem[];
  initialDocId?: string;
  initialCategories?: string[];
}) {
  const router = useRouter();
  const [docs, setDocs] = useState<DocumentItem[]>(initialDocs);
  const [categories, setCategories] = useState<string[]>(initialCategories);
  const [activeId, setActiveId] = useState<string | null>(
    () => (initialDocId && initialDocs.some((d) => d.id === initialDocId) ? initialDocId : initialDocs[0]?.id ?? null),
  );
  const [categoryFilter, setCategoryFilter] = useState("");
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<EditorMode>("split");

  const [manageCatOpen, setManageCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [catBusy, setCatBusy] = useState(false);
  const [renamingCat, setRenamingCat] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmDeleteCat, setConfirmDeleteCat] = useState<string | null>(null);

  const activeDoc = useMemo(() => docs.find((d) => d.id === activeId) ?? null, [docs, activeId]);

  const [title, setTitle] = useState(activeDoc?.title ?? "");
  const [category, setCategory] = useState(
    activeDoc?.category ?? initialCategories[0] ?? FALLBACK_DOC_CATEGORY,
  );
  const [content, setContent] = useState(activeDoc?.content ?? "");
  const [tagsText, setTagsText] = useState(activeDoc?.tags.join(", ") ?? "");
  const [saveState, setSaveState] = useState<"idle" | "dirty" | "saving" | "saved">("idle");
  const [creating, setCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const hydratedDocId = useRef<string | null>(activeDoc?.id ?? null);
  const activeIdRef = useRef<string | null>(activeId);
  const editSeqRef = useRef<number>(0);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftRef = useRef({
    docId: activeDoc?.id ?? null,
    title: activeDoc?.title ?? "",
    category: activeDoc?.category ?? "知识笔记",
    content: activeDoc?.content ?? "",
    tagsText: activeDoc?.tags.join(", ") ?? "",
    dirty: false,
  });

  activeIdRef.current = activeId;

  function parseTagsList(rawTags: string): string[] {
    return [
      ...new Set(
        rawTags
          .split(/[,，\s]+/)
          .map((t) => t.replace(/^#/, "").trim())
          .filter(Boolean),
      ),
    ];
  }

  function markDraftDirty(patch: Partial<{ title: string; category: string; content: string; tagsText: string }>) {
    editSeqRef.current += 1;
    draftRef.current = {
      ...draftRef.current,
      ...patch,
      docId: activeIdRef.current,
      dirty: true,
    };
    setSaveState("dirty");
  }

  useEffect(() => {
    if (!activeDoc) {
      hydratedDocId.current = null;
      draftRef.current = {
        docId: null,
        title: "",
        category: "知识笔记",
        content: "",
        tagsText: "",
        dirty: false,
      };
      return;
    }
    if (hydratedDocId.current === activeDoc.id) return;
    hydratedDocId.current = activeDoc.id;
    editSeqRef.current += 1;
    const nextTagsText = activeDoc.tags.join(", ");
    setTitle(activeDoc.title);
    setCategory(activeDoc.category);
    setContent(activeDoc.content);
    setTagsText(nextTagsText);
    draftRef.current = {
      docId: activeDoc.id,
      title: activeDoc.title,
      category: activeDoc.category,
      content: activeDoc.content,
      tagsText: nextTagsText,
      dirty: false,
    };
    setSaveState("idle");
  }, [activeDoc]);

  const allCategories = useMemo(() => {
    const set = new Set<string>(categories);
    for (const doc of docs) {
      if (doc.category) set.add(doc.category);
    }
    return [...set];
  }, [categories, docs]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const doc of docs) {
      map.set(doc.category, (map.get(doc.category) ?? 0) + 1);
    }
    return map;
  }, [docs]);

  const deleteFallbackPreview = useMemo(() => {
    if (!confirmDeleteCat) return FALLBACK_DOC_CATEGORY;
    const remaining = allCategories.filter((c) => c !== confirmDeleteCat);
    return resolveFallbackDocCategory(remaining);
  }, [allCategories, confirmDeleteCat]);

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return docs.filter((d) => {
      if (categoryFilter && d.category !== categoryFilter) return false;
      if (!q) return true;
      return d.title.toLowerCase().includes(q) || d.content.toLowerCase().includes(q);
    });
  }, [categoryFilter, docs, query]);

  async function saveCurrent(
    docId: string,
    payload: { title: string; category: string; content: string; tags: string[] },
    capturedSeq: number,
  ) {
    if (!payload.title.trim()) return;
    if (activeIdRef.current === docId) {
      setSaveState("saving");
    }
    try {
      const updatedRaw = await apiFetch<Parameters<typeof serializeDocument>[0]>(`/api/documents/${docId}`, {
        method: "PATCH",
        ...jsonBody(payload),
      });
      const updated = serializeDocument(updatedRaw);
      setDocs((prev) => prev.map((d) => (d.id === docId ? updated : d)));
      if (activeIdRef.current === docId && editSeqRef.current === capturedSeq) {
        draftRef.current.dirty = false;
        setSaveState("saved");
      }
    } catch (error) {
      if (activeIdRef.current === docId && editSeqRef.current === capturedSeq) {
        setSaveState("dirty");
      }
      toast.error(error instanceof Error ? error.message : "自动保存失败");
    }
  }

  function flushPendingDraft() {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const snap = draftRef.current;
    if (!snap.dirty || !snap.docId) return;
    const seq = editSeqRef.current;
    snap.dirty = false;
    void saveCurrent(
      snap.docId,
      {
        title: snap.title.trim() || "未命名文档",
        category: snap.category,
        content: snap.content,
        tags: parseTagsList(snap.tagsText),
      },
      seq,
    );
  }

  useEffect(() => {
    if (!activeDoc || saveState !== "dirty") return;
    const docId = activeDoc.id;
    const seq = editSeqRef.current;
    const parsedTags = parseTagsList(tagsText);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void saveCurrent(
        docId,
        {
          title: title.trim() || "未命名文档",
          category,
          content,
          tags: parsedTags,
        },
        seq,
      );
    }, 1000);
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [activeDoc, category, content, saveState, tagsText, title]);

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

  async function createDoc() {
    flushPendingDraft();
    setCreating(true);
    try {
      const defaultCategory =
        categoryFilter ||
        (allCategories.includes(FALLBACK_DOC_CATEGORY)
          ? FALLBACK_DOC_CATEGORY
          : allCategories[0] ?? FALLBACK_DOC_CATEGORY);
      const createdRaw = await apiFetch<Parameters<typeof serializeDocument>[0]>("/api/documents", {
        method: "POST",
        ...jsonBody({
          title: "新建长文档",
          category: defaultCategory,
          content: "# 新建长文档\n\n开始撰写…",
        }),
      });
      const created = serializeDocument(createdRaw);
      setDocs((prev) => [created, ...prev]);
      hydratedDocId.current = null;
      setActiveId(created.id);
      router.replace(`/memos/docs/${created.id}`, { scroll: false });
      toast.success("已新建文档");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "创建失败");
    } finally {
      setCreating(false);
    }
  }

  async function togglePin() {
    if (!activeDoc) return;
    const updatedRaw = await apiFetch<Parameters<typeof serializeDocument>[0]>(`/api/documents/${activeDoc.id}`, {
      method: "PATCH",
      ...jsonBody({ pinned: !activeDoc.pinned }),
    });
    const updated = serializeDocument(updatedRaw);
    setDocs((prev) => prev.map((d) => (d.id === activeDoc.id ? updated : d)));
  }

  async function deleteDoc() {
    if (!activeDoc) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/documents/${activeDoc.id}`, { method: "DELETE" });
      const remaining = docs.filter((d) => d.id !== activeDoc.id);
      setDocs(remaining);
      hydratedDocId.current = null;
      const next = remaining[0]?.id ?? null;
      setActiveId(next);
      setConfirmDelete(false);
      router.replace(next ? `/memos/docs/${next}` : "/memos/docs", { scroll: false });
      toast.success("文档已删除");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  }

  function exportMarkdown() {
    if (!activeDoc) return;
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(title || "document").replace(/[\\/:*?"<>|]/g, "_")}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function insertUploadedImage(file: File) {
    if (!activeDoc) return;
    try {
      const att = await uploadImageFile(file, "document", activeDoc.id);
      const nextContent = `${content}${content && !content.endsWith("\n") ? "\n" : ""}![${att.filename}](${att.url})\n`;
      setContent(nextContent);
      markDraftDirty({ content: nextContent });
      toast.success("图片已插入文档");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "图片上传失败");
    }
  }

  async function handleAddCategory(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = normalizeDocCategoryName(newCatName);
    if (!trimmed) return;
    if (allCategories.includes(trimmed)) {
      toast.info(`分类「${trimmed}」已存在`);
      setNewCatName("");
      return;
    }
    setCatBusy(true);
    try {
      const res = await apiFetch<{ categories: string[]; added: string }>(
        "/api/documents/categories",
        {
          method: "POST",
          ...jsonBody({ name: trimmed }),
        },
      );
      setCategories(res.categories);
      setNewCatName("");
      toast.success(`已添加分类「${res.added}」`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加分类失败");
    } finally {
      setCatBusy(false);
    }
  }

  async function handleRenameCategory(oldName: string) {
    const nextName = normalizeDocCategoryName(renameDraft);
    if (!nextName) {
      toast.error("分类名称不能为空");
      return;
    }
    if (nextName === oldName) {
      setRenamingCat(null);
      setRenameDraft("");
      return;
    }
    setCatBusy(true);
    try {
      const res = await apiFetch<{
        categories: string[];
        updatedDocs: number;
        oldName: string;
        newName: string;
      }>("/api/documents/categories", {
        method: "PATCH",
        ...jsonBody({ oldName, newName: nextName }),
      });
      setCategories(res.categories);
      setDocs((prev) =>
        prev.map((d) => (d.category === res.oldName ? { ...d, category: res.newName } : d)),
      );
      setCategoryFilter((prev) => (prev === res.oldName ? res.newName : prev));
      if (category === res.oldName) {
        setCategory(res.newName);
        draftRef.current.category = res.newName;
      }
      setRenamingCat(null);
      setRenameDraft("");
      toast.success(
        res.updatedDocs > 0
          ? `已重命名为「${res.newName}」，同步更新 ${res.updatedDocs} 篇文档`
          : `已重命名为「${res.newName}」`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "重命名分类失败");
    } finally {
      setCatBusy(false);
    }
  }

  async function executeDeleteCategory(targetName: string) {
    setCatBusy(true);
    try {
      const remaining = allCategories.filter((c) => c !== targetName);
      const preferredFallback = resolveFallbackDocCategory(remaining);
      const res = await apiFetch<{
        categories: string[];
        movedDocs: number;
        deleted: string;
        fallback: string;
      }>("/api/documents/categories", {
        method: "DELETE",
        ...jsonBody({ name: targetName, fallback: preferredFallback }),
      });
      setCategories(res.categories);
      setDocs((prev) =>
        prev.map((d) => (d.category === res.deleted ? { ...d, category: res.fallback } : d)),
      );
      setCategoryFilter((prev) => (prev === res.deleted ? "" : prev));
      if (category === res.deleted) {
        setCategory(res.fallback);
        draftRef.current.category = res.fallback;
      }
      if (renamingCat === res.deleted) {
        setRenamingCat(null);
        setRenameDraft("");
      }
      setConfirmDeleteCat(null);
      toast.success(
        res.movedDocs > 0
          ? `已删除「${res.deleted}」，${res.movedDocs} 篇文档已归入「${res.fallback}」`
          : `已删除分类「${res.deleted}」`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除分类失败");
    } finally {
      setCatBusy(false);
    }
  }

  return (
    <div data-section="memos" className="fade-up space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow">DOCUMENTS · KNOWLEDGE</p>
          <h1 className="display mt-1.5 text-3xl leading-[1.1] sm:text-[2.5rem]">轻量长文档</h1>
          <p className="mt-2 text-sm text-muted">
            沉淀底层逻辑、自我认知、里程碑与知识笔记，支持自动保存与 Markdown 导出。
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

          <Button size="sm" variant="accent" loading={creating} onClick={() => void createDoc()}>
            <Plus className="size-3.5" /> 新建文档
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setCategoryFilter("")}
          className={cn(
            "rounded-full border px-3 py-1 text-xs transition-colors",
            !categoryFilter ? "border-line-strong bg-surface-2 text-ink" : "border-line text-muted hover:text-ink",
          )}
        >
          全部（{docs.length}）
        </button>
        {allCategories.map((cat) => {
          const count = categoryCounts.get(cat) ?? 0;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(categoryFilter === cat ? "" : cat)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs transition-colors",
                categoryFilter === cat
                  ? "border-[color-mix(in_srgb,var(--section)_45%,transparent)] bg-[color-mix(in_srgb,var(--section)_12%,transparent)] text-[var(--section)]"
                  : "border-line text-muted hover:text-ink",
              )}
            >
              {cat}
              {count > 0 ? `（${count}）` : ""}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setManageCatOpen(true)}
          className="inline-flex items-center gap-1 rounded-full border border-dashed border-line-strong px-2.5 py-1 text-xs text-muted transition-colors hover:border-line-strong hover:bg-surface-2 hover:text-ink"
        >
          <FolderCog className="size-3.5" />
          管理分类
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[270px_1fr]">
        <aside className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-3.5 -translate-y-1/2 text-muted" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索文档…"
              className="h-9 pl-8"
            />
          </div>

          <div className="surface-card max-h-[66vh] divide-y divide-line overflow-y-auto">
            {filteredDocs.length === 0 ? (
              <p className="p-6 text-center text-xs text-muted">暂无文档</p>
            ) : (
              filteredDocs.map((doc) => {
                const active = doc.id === activeDoc?.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => {
                      if (doc.id === activeId) return;
                      flushPendingDraft();
                      setActiveId(doc.id);
                      router.replace(`/memos/docs/${doc.id}`, { scroll: false });
                    }}
                    className={cn(
                      "block w-full px-3.5 py-3 text-left transition-colors",
                      active ? "bg-surface-2" : "hover:bg-surface-2/50",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-medium text-ink">{doc.title}</p>
                      {doc.pinned ? <Pin className="size-3 shrink-0 text-[var(--accent)]" /> : null}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-muted">
                      <span>{doc.category}</span>
                      <span className="font-mono">{formatRelative(doc.updatedAt)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <div>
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
            <div className="surface-card flex min-h-[640px] flex-col overflow-hidden">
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
                    value={category}
                    onChange={(v) => {
                      setCategory(v);
                      markDraftDirty({ category: v });
                    }}
                    size="sm"
                    className="w-[120px]"
                    aria-label="文档分类"
                    options={allCategories.map((c) => ({ value: c, label: c }))}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 font-mono text-xs text-muted">
                    {saveState === "saving"
                      ? "保存中…"
                      : saveState === "dirty"
                        ? "未保存"
                        : saveState === "saved"
                          ? "已保存"
                          : ""}
                  </span>

                  <div data-surface="well" className="inline-flex rounded-[var(--primitive-radius-control)] p-0.5">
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
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) void insertUploadedImage(file);
                    }}
                  />
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="插入图片"
                  >
                    <ImagePlus className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="outline"
                    onClick={() => void togglePin()}
                    aria-label={activeDoc.pinned ? "取消置顶" : "置顶文档"}
                  >
                    {activeDoc.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="outline"
                    onClick={exportMarkdown}
                    aria-label="导出 Markdown"
                  >
                    <Download className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    className="text-[var(--apple-red)]"
                    onClick={() => setConfirmDelete(true)}
                    aria-label="删除文档"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>

              <div className="border-b border-line px-4 py-2">
                <Input
                  value={tagsText}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTagsText(val);
                    markDraftDirty({ tagsText: val });
                  }}
                  placeholder="标签（逗号分隔，例如：思考, 原则）"
                  className="h-8 border-0 bg-transparent px-0 text-xs shadow-none"
                />
              </div>

              <div
                className={cn(
                  "grid flex-1 divide-y divide-line lg:divide-x lg:divide-y-0",
                  mode === "split" ? "lg:grid-cols-2" : "grid-cols-1",
                )}
              >
                {mode !== "preview" ? (
                  <textarea
                    value={content}
                    onChange={(e) => {
                      const val = e.target.value;
                      setContent(val);
                      markDraftDirty({ content: val });
                    }}
                    onPaste={(e) => {
                      const items = Array.from(e.clipboardData?.items ?? []);
                      const file = items
                        .find((i) => i.kind === "file" && i.type.startsWith("image/"))
                        ?.getAsFile();
                      if (file) {
                        e.preventDefault();
                        void insertUploadedImage(file);
                      }
                    }}
                    placeholder="开始使用 Markdown 写作…"
                    className="min-h-[520px] w-full resize-none bg-transparent p-5 font-mono text-sm leading-relaxed text-ink outline-none"
                  />
                ) : null}

                {mode !== "edit" ? (
                  <div className="markdown min-h-[520px] overflow-y-auto p-5">
                    {content.trim() ? (
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
                    ) : (
                      <p className="text-sm text-muted">暂无正文内容</p>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        onConfirm={() => void deleteDoc()}
        loading={deleting}
        title={`删除文档「${activeDoc?.title ?? ""}」？`}
        description="删除后无法恢复。"
      />

      <Dialog
        open={manageCatOpen}
        onOpenChange={(open) => {
          setManageCatOpen(open);
          if (!open) {
            setRenamingCat(null);
            setRenameDraft("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>管理长文档分类</DialogTitle>
            <DialogDescription>
              新增、重命名或删除文档分类。重命名会同步更新该分类下的所有文档；删除有文档的分类时会自动将文档归入兜底分类。
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAddCategory} className="mt-3 flex items-center gap-2">
            <Input
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              maxLength={24}
              placeholder="输入新分类名称（最多 24 字）…"
              className="h-9 flex-1"
            />
            <Button
              type="submit"
              size="sm"
              variant="accent"
              loading={catBusy}
              disabled={!newCatName.trim()}
            >
              <Plus className="size-3.5" /> 添加
            </Button>
          </form>

          <div className="mt-3 max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line">
            {allCategories.map((cat) => {
              const count = categoryCounts.get(cat) ?? 0;
              const isRenaming = renamingCat === cat;
              const canDelete = allCategories.length > 1;
              return (
                <div key={cat} className="flex items-center justify-between gap-2 px-3 py-2">
                  {isRenaming ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleRenameCategory(cat);
                      }}
                      className="flex flex-1 items-center gap-1.5"
                    >
                      <Input
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        maxLength={24}
                        className="h-8 flex-1 text-xs"
                      />
                      <Button
                        type="submit"
                        size="icon-sm"
                        variant="accent"
                        loading={catBusy}
                        aria-label="确认重命名"
                      >
                        <Check className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        onClick={() => {
                          setRenamingCat(null);
                          setRenameDraft("");
                        }}
                        aria-label="取消重命名"
                      >
                        <X className="size-3.5" />
                      </Button>
                    </form>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <span className="truncate text-sm font-medium text-ink">{cat}</span>
                        <span className="ml-2 font-mono text-xs text-muted">{count} 篇</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          disabled={catBusy}
                          onClick={() => {
                            setRenamingCat(cat);
                            setRenameDraft(cat);
                          }}
                          aria-label={`重命名分类 ${cat}`}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          disabled={catBusy || !canDelete}
                          title={!canDelete ? "至少保留一个分类" : `删除分类 ${cat}`}
                          className="text-[var(--apple-red)]"
                          onClick={() => {
                            if (count > 0) {
                              setConfirmDeleteCat(cat);
                            } else {
                              void executeDeleteCategory(cat);
                            }
                          }}
                          aria-label={`删除分类 ${cat}`}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <DialogFooter className="mt-3">
            <Button type="button" variant="outline" onClick={() => setManageCatOpen(false)}>
              完成
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDeleteCat)}
        onOpenChange={(open) => {
          if (!open && !catBusy) setConfirmDeleteCat(null);
        }}
        onConfirm={() => confirmDeleteCat && void executeDeleteCategory(confirmDeleteCat)}
        loading={catBusy}
        title={`删除分类「${confirmDeleteCat ?? ""}」？`}
        description={
          confirmDeleteCat
            ? `该分类下共有 ${categoryCounts.get(confirmDeleteCat) ?? 0} 篇文档，删除后将自动归入「${deleteFallbackPreview}」，不会丢失文档内容。`
            : ""
        }
      />
    </div>
  );
}
