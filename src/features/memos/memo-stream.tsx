"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  Copy,
  FileText,
  Link2,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Search,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useContextMenu } from "@/components/ui/context-menu";
import {
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { EmptyState } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { entryDetailHref, sectionOf } from "@/lib/media";
import { extractTagsFromContent, normalizeTagName } from "@/lib/memo-tags";
import { cn, formatRelative } from "@/lib/utils";
import { MemoComposer } from "./memo-composer";
import { MemoMarkdown } from "./memo-markdown";
import { MemoSidebar } from "./memo-sidebar";
import { serializeMemo, type MemoItem, type MemoStatsData } from "./types";

export function MemoStream({
  initialMemos,
  initialTotal,
  initialStats,
  initialTag = "",
  initialDate = "",
}: {
  initialMemos: MemoItem[];
  initialTotal: number;
  initialStats: MemoStatsData;
  initialTag?: string;
  initialDate?: string;
}) {
  const router = useRouter();
  const [memos, setMemos] = useState<MemoItem[]>(initialMemos);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [stats, setStats] = useState<MemoStatsData>(initialStats);
  const [loading, setLoading] = useState(false);

  const [query, setQuery] = useState("");
  const [activeTag, setActiveTag] = useState(initialTag);
  const [activeDate, setActiveDate] = useState(initialDate);
  const [hasAttachments, setHasAttachments] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const [renamingTag, setRenamingTag] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState("");
  const [tagMutationBusy, setTagMutationBusy] = useState(false);
  const [confirmDeleteTag, setConfirmDeleteTag] = useState<string | null>(null);

  const availableTags = useMemo(() => stats.tagCounts.map((t) => t.tag), [stats.tagCounts]);
  const mountedRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const reqSeqRef = useRef(0);

  const reloadAll = useCallback(
    async (opts?: {
      tag?: string;
      date?: string;
      q?: string;
      archived?: boolean;
      hasAttachments?: boolean;
    }) => {
      const nextTag = opts?.tag ?? activeTag;
      const nextDate = opts?.date ?? activeDate;
      const nextQ = opts?.q ?? query;
      const nextArchived = opts?.archived ?? showArchived;
      const nextHasAtt = opts?.hasAttachments ?? hasAttachments;

      const params = new URLSearchParams();
      if (nextTag) params.set("tag", nextTag);
      if (nextDate) params.set("date", nextDate);
      if (nextQ.trim()) params.set("q", nextQ.trim());
      if (nextArchived) params.set("archived", "1");
      if (nextHasAtt) params.set("hasAttachments", "1");
      params.set("pageSize", "50");

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const seq = ++reqSeqRef.current;

      setLoading(true);
      try {
        const [memosResp, nextStats] = await Promise.all([
          fetch(`/api/memos?${params.toString()}`, { signal: controller.signal }),
          apiFetch<MemoStatsData>("/api/memos/stats", { signal: controller.signal }),
        ]);
        if (!memosResp.ok) throw new Error(`HTTP ${memosResp.status}`);
        const memosRes = await memosResp.json();
        if (seq !== reqSeqRef.current) return;
        if (memosRes?.data) {
          setMemos((memosRes.data as Parameters<typeof serializeMemo>[0][]).map(serializeMemo));
          setTotal(memosRes.meta?.total ?? memosRes.data.length);
          setPage(1);
        }
        setStats(nextStats);
        window.dispatchEvent(
          new CustomEvent("anon:workbench-counts", { detail: { memos: nextStats.total } }),
        );
      } catch (error) {
        if ((error as { name?: string })?.name === "AbortError") return;
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [activeDate, activeTag, hasAttachments, query, showArchived],
  );

  const loadMore = useCallback(async () => {
    if (loadingMore || memos.length >= total) return;
    const nextPage = page + 1;
    const params = new URLSearchParams();
    if (activeTag) params.set("tag", activeTag);
    if (activeDate) params.set("date", activeDate);
    if (query.trim()) params.set("q", query.trim());
    if (showArchived) params.set("archived", "1");
    if (hasAttachments) params.set("hasAttachments", "1");
    params.set("page", String(nextPage));
    params.set("pageSize", "50");

    setLoadingMore(true);
    try {
      const resp = await fetch(`/api/memos?${params.toString()}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const res = await resp.json();
      if (Array.isArray(res?.data)) {
        const nextRows = (res.data as Parameters<typeof serializeMemo>[0][]).map(serializeMemo);
        setMemos((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          return [...prev, ...nextRows.filter((m) => !seen.has(m.id))];
        });
        setPage(nextPage);
        if (typeof res.meta?.total === "number") setTotal(res.meta.total);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载更多失败");
    } finally {
      setLoadingMore(false);
    }
  }, [activeDate, activeTag, hasAttachments, loadingMore, memos.length, page, query, showArchived, total]);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (typeof window !== "undefined") {
      const nextParams = new URLSearchParams();
      if (activeTag) nextParams.set("tag", activeTag);
      if (activeDate) nextParams.set("date", activeDate);
      const qs = nextParams.toString();
      window.history.replaceState(null, "", qs ? `/memos?${qs}` : "/memos");
    }
    const timer = setTimeout(() => {
      void reloadAll();
    }, 180);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTag, activeDate, hasAttachments, showArchived, query]);

  const handleCreate = useCallback(
    async (payload: { content: string; attachmentIds: string[] }) => {
      await apiFetch("/api/memos", {
        method: "POST",
        ...jsonBody({ content: payload.content, attachmentIds: payload.attachmentIds }),
      });
      toast.success("已发布 Memo");
      await reloadAll({ archived: false });
      setShowArchived(false);
    },
    [reloadAll],
  );

  const handleUpdate = useCallback(
    async (id: string, patch: Record<string, unknown>) => {
      await apiFetch(`/api/memos/${id}`, {
        method: "PATCH",
        ...jsonBody(patch),
      });
      setEditingId(null);
      await reloadAll();
    },
    [reloadAll],
  );

  const handleDelete = useCallback(
    async (id: string) => {
      setDeleting(true);
      try {
        await apiFetch(`/api/memos/${id}`, { method: "DELETE" });
        toast.success("Memo 已删除");
        setConfirmDeleteId(null);
        await reloadAll();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "删除失败");
      } finally {
        setDeleting(false);
      }
    },
    [reloadAll],
  );

  const handleAddRelation = useCallback(
    async (memoId: string, relatedMemoId: string) => {
      try {
        await apiFetch(`/api/memos/${memoId}/relations`, {
          method: "POST",
          ...jsonBody({ relatedMemoId, relationType: "reference" }),
        });
        toast.success("已建立关联");
        await reloadAll();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "关联失败");
      }
    },
    [reloadAll],
  );

  const handleRemoveRelation = useCallback(
    async (memoId: string, relatedMemoId: string) => {
      await apiFetch(`/api/memos/${memoId}/relations?relatedMemoId=${encodeURIComponent(relatedMemoId)}`, {
        method: "DELETE",
      });
      await reloadAll();
    },
    [reloadAll],
  );

  const handleToggleTag = useCallback((tag: string) => {
    setActiveTag((prev) => (prev === tag ? "" : tag));
  }, []);

  async function handleRenameTagSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!renamingTag) return;
    const nextName = normalizeTagName(renameTarget);
    if (!nextName) {
      toast.error("请输入合法的新标签名（不能包含空格或 #）");
      return;
    }
    setTagMutationBusy(true);
    try {
      const res = await apiFetch<{ updated: number; oldTag: string; newTag: string }>(
        "/api/memos/tags",
        {
          method: "PATCH",
          ...jsonBody({ oldTag: renamingTag, newTag: nextName }),
        },
      );
      toast.success(`已将 #${res.oldTag} 重命名为 #${res.newTag}（更新 ${res.updated} 条）`);
      let nextActiveTag = activeTag;
      if (activeTag === res.oldTag) {
        nextActiveTag = res.newTag;
      } else if (activeTag.startsWith(`${res.oldTag}/`)) {
        nextActiveTag = `${res.newTag}${activeTag.slice(res.oldTag.length)}`;
      }
      setRenamingTag(null);
      setRenameTarget("");
      setActiveTag(nextActiveTag);
      await reloadAll({ tag: nextActiveTag });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "重命名标签失败");
    } finally {
      setTagMutationBusy(false);
    }
  }

  async function handleDeleteTagConfirm() {
    if (!confirmDeleteTag) return;
    setTagMutationBusy(true);
    try {
      const res = await apiFetch<{ updated: number; tag: string }>("/api/memos/tags", {
        method: "DELETE",
        ...jsonBody({ tag: confirmDeleteTag }),
      });
      toast.success(`已移除 #${res.tag}（影响 ${res.updated} 条 Memo）`);
      const clearedActive =
        activeTag === res.tag || activeTag.startsWith(`${res.tag}/`) ? "" : activeTag;
      setConfirmDeleteTag(null);
      setActiveTag(clearedActive);
      await reloadAll({ tag: clearedActive });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "移除标签失败");
    } finally {
      setTagMutationBusy(false);
    }
  }

  return (
    <div data-section="memos" className="fade-up space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="display text-3xl leading-[1.1] sm:text-[2.5rem]">Memos 笔记</h1>
          <p className="mt-2 text-sm text-muted">
            随手记录灵感、摘抄与知识碎片，支持 Markdown、#标签树与本地图片附件。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            variant="segmented"
            size="md"
            value="stream"
            onValueChange={(val) => {
              if (val === "docs") router.push("/memos/docs");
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

          <div className="relative w-full sm:w-[220px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-3.5 -translate-y-1/2 text-muted" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索闪念…"
              className="h-9 pl-8"
            />
          </div>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <MemoSidebar
          stats={stats}
          activeTag={activeTag}
          activeDate={activeDate}
          hasAttachments={hasAttachments}
          showArchived={showArchived}
          onSelectTag={setActiveTag}
          onSelectDate={setActiveDate}
          onToggleAttachments={() => setHasAttachments((v) => !v)}
          onToggleArchived={() => setShowArchived((v) => !v)}
          onRenameTag={(tag) => {
            setRenamingTag(tag);
            setRenameTarget(tag);
          }}
          onDeleteTag={(tag) => setConfirmDeleteTag(tag)}
        />

        <div className="space-y-5">
          {!showArchived ? (
            <MemoComposer availableTags={availableTags} onSubmit={handleCreate} />
          ) : null}

          {activeTag || activeDate || hasAttachments || showArchived || query.trim() ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-muted">筛选结果 {total} 条：</span>
              {activeTag ? (
                <FilterPill label={`#${activeTag}`} onClear={() => setActiveTag("")} />
              ) : null}
              {activeDate ? (
                <FilterPill label={activeDate} onClear={() => setActiveDate("")} />
              ) : null}
              {hasAttachments ? (
                <FilterPill label="仅含图片" onClear={() => setHasAttachments(false)} />
              ) : null}
              {showArchived ? (
                <FilterPill label="已归档" onClear={() => setShowArchived(false)} />
              ) : null}
              {query.trim() ? (
                <FilterPill label={`关键词: ${query.trim()}`} onClear={() => setQuery("")} />
              ) : null}
            </div>
          ) : null}

          {memos.length === 0 ? (
            <EmptyState
              icon={<StickyNote className="size-8" />}
              title={loading ? "正在加载…" : "没有匹配的 Memo"}
              description={
                showArchived
                  ? "归档箱还是空的。"
                  : "在上方输入框写下第一条闪念，用 #标签 为它分类。"
              }
            />
          ) : (
            <div className="space-y-3.5">
              {memos.map((memo) =>
                editingId === memo.id ? (
                  <MemoComposer
                    key={memo.id}
                    autoFocus
                    initialContent={memo.content}
                    initialAttachments={memo.attachments}
                    availableTags={availableTags}
                    submitLabel="保存"
                    onCancel={() => setEditingId(null)}
                    onSubmit={(payload) =>
                      handleUpdate(memo.id, {
                        content: payload.content,
                        attachmentIds: payload.attachmentIds,
                      })
                    }
                  />
                ) : (
                  <MemoCard
                    key={memo.id}
                    memo={memo}
                    allMemos={memos}
                    activeTag={activeTag}
                    onEdit={setEditingId}
                    onUpdate={handleUpdate}
                    onRequestDelete={setConfirmDeleteId}
                    onToggleTag={handleToggleTag}
                    onOpenLightbox={setLightboxUrl}
                    onAddRelation={handleAddRelation}
                    onRemoveRelation={handleRemoveRelation}
                  />
                ),
              )}

              {memos.length < total ? (
                <div className="flex flex-col items-center gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={loadingMore}
                    onClick={() => void loadMore()}
                  >
                    加载更多（已显示 {memos.length} / {total} 条）
                  </Button>
                </div>
              ) : total > 0 ? (
                <p className="pt-2 text-center font-mono text-xs text-muted">
                  已显示全部 {total} 条
                </p>
              ) : null}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmDeleteId)}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteId(null);
        }}
        onConfirm={() => confirmDeleteId && void handleDelete(confirmDeleteId)}
        loading={deleting}
        title="删除这条 Memo？"
        description="删除后无法恢复，关联关系也会一并移除。"
      />

      <Dialog
        open={Boolean(renamingTag)}
        onOpenChange={(open) => {
          if (!open) {
            setRenamingTag(null);
            setRenameTarget("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>重命名标签</DialogTitle>
            <DialogDescription>
              将批量更新正文与标签栏中的所有{" "}
              <code className="font-mono text-ink">#{renamingTag}</code>（含其嵌套子标签）。
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRenameTagSubmit} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="rename-memo-tag">新标签名称（不含 #）</Label>
              <Input
                id="rename-memo-tag"
                autoFocus
                value={renameTarget}
                onChange={(e) => setRenameTarget(e.target.value)}
                placeholder="例如：阅读/方法论"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setRenamingTag(null);
                  setRenameTarget("");
                }}
              >
                取消
              </Button>
              <Button type="submit" variant="accent" loading={tagMutationBusy} disabled={!renameTarget.trim()}>
                确认重命名
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDeleteTag)}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteTag(null);
        }}
        onConfirm={() => void handleDeleteTagConfirm()}
        loading={tagMutationBusy}
        title={`批量移除标签 #${confirmDeleteTag ?? ""}？`}
        description="将从所有包含该标签（含嵌套子标签）的 Memo 正文与标签列表里移除它，Memo 本体不会被删除。"
      />

      <Dialog
        open={Boolean(lightboxUrl)}
        onOpenChange={(open) => {
          if (!open) setLightboxUrl(null);
        }}
      >
        <DialogContent className="max-w-4xl p-3" accessibilityTitle="图片预览">
          {lightboxUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={lightboxUrl}
              alt="图片预览"
              decoding="async"
              className="max-h-[80vh] w-full rounded-xl object-contain"
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const MemoCard = memo(function MemoCard({
  memo,
  allMemos,
  activeTag,
  onEdit,
  onUpdate,
  onRequestDelete,
  onToggleTag,
  onOpenLightbox,
  onAddRelation,
  onRemoveRelation,
}: {
  memo: MemoItem;
  allMemos: MemoItem[];
  activeTag: string;
  onEdit: (id: string) => void;
  onUpdate: (id: string, patch: Record<string, unknown>) => Promise<void>;
  onRequestDelete: (id: string) => void;
  onToggleTag: (tag: string) => void;
  onOpenLightbox: (url: string) => void;
  onAddRelation: (memoId: string, relatedMemoId: string) => Promise<void>;
  onRemoveRelation: (memoId: string, relatedMemoId: string) => Promise<void>;
}) {
  const [relationOpen, setRelationOpen] = useState(false);
  const { openContextMenu } = useContextMenu();

  const otherMemos = useMemo(() => {
    if (!relationOpen) return [];
    const linked = new Set(memo.relations.map((r) => r.relatedMemoId));
    const list: MemoItem[] = [];
    for (const m of allMemos) {
      if (m.id !== memo.id && !linked.has(m.id)) {
        list.push(m);
        if (list.length >= 10) break;
      }
    }
    return list;
  }, [allMemos, memo.id, memo.relations, relationOpen]);

  const extraTags = useMemo(() => {
    if (!memo.tags.length) return [];
    const inlineTags = new Set(extractTagsFromContent(memo.content));
    return memo.tags.filter((tag) => !inlineTags.has(tag));
  }, [memo.content, memo.tags]);

  return (
    <article
      onContextMenu={(e) => {
        openContextMenu(e, {
          title: "闪念笔记",
          subtitle: memo.content.replace(/\s+/g, " ").trim().slice(0, 32),
          items: [
            {
              type: "item",
              label: "编辑内容",
              icon: <Pencil />,
              onSelect: () => onEdit(memo.id),
            },
            {
              type: "item",
              label: memo.pinned ? "取消置顶" : "置顶闪念",
              icon: memo.pinned ? <PinOff /> : <Pin />,
              onSelect: () => void onUpdate(memo.id, { pinned: !memo.pinned }),
            },
            {
              type: "item",
              label: "复制全文",
              icon: <Copy />,
              onSelect: () => {
                void navigator.clipboard.writeText(memo.content);
                toast.success("已复制 Markdown");
              },
            },
            {
              type: "item",
              label: memo.archived ? "恢复归档" : "归档闪念",
              icon: memo.archived ? <ArchiveRestore /> : <Archive />,
              onSelect: () => void onUpdate(memo.id, { archived: !memo.archived }),
            },
            { type: "separator" },
            {
              type: "item",
              label: "删除闪念",
              icon: <Trash2 />,
              danger: true,
              onSelect: () => onRequestDelete(memo.id),
            },
          ],
        });
      }}
      style={{ contentVisibility: "auto", containIntrinsicSize: "auto 140px" }}
      className={cn(
        "surface-card p-4 transition-colors",
        memo.pinned && "border-[color-mix(in_srgb,var(--section)_45%,var(--line))]",
      )}
    >
      <header className="mb-2 flex items-center justify-between gap-2 text-xs text-muted">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono">{formatRelative(memo.createdAt)}</span>
          {memo.pinned ? (
            <Badge variant="section" size="sm">
              <Pin className="size-3" /> 置顶
            </Badge>
          ) : null}
          {memo.source === "api" ? (
            <Badge variant="outline" size="sm">
              API
            </Badge>
          ) : null}
          {memo.linkedItem ? (
            <Link
              href={entryDetailHref(sectionOf(memo.linkedItem.type).key, memo.linkedItem.id)}
              className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-ink-soft hover:text-ink"
            >
              关联：{memo.linkedItem.title}
            </Link>
          ) : null}
        </div>

        <div className="flex items-center gap-1">
          <Popover open={relationOpen} onOpenChange={setRelationOpen}>
            <PopoverTrigger asChild>
              <Button type="button" size="icon-sm" variant="ghost" aria-label="关联其他 Memo">
                <Link2 className="size-3.5" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" width="md" className="p-2">
              <p className="px-2 py-1 text-xs font-medium text-muted">关联到另一条 Memo</p>
              {otherMemos.length === 0 ? (
                <p className="px-2 py-3 text-xs text-muted">暂无可关联的其他 Memo</p>
              ) : (
                <div className="max-h-56 space-y-1 overflow-y-auto">
                  {otherMemos.map((target) => (
                    <button
                      key={target.id}
                      type="button"
                      onClick={() => {
                        setRelationOpen(false);
                        void onAddRelation(memo.id, target.id);
                      }}
                      className="block w-full truncate rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-soft hover:bg-surface-2"
                    >
                      {target.content.replace(/\s+/g, " ").trim().slice(0, 48)}
                    </button>
                  ))}
                </div>
              )}
            </PopoverContent>
          </Popover>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="icon-sm" variant="ghost" aria-label="更多操作">
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onEdit(memo.id)}>
                <Pencil className="size-3.5" /> 编辑
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void onUpdate(memo.id, { pinned: !memo.pinned })}>
                {memo.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
                {memo.pinned ? "取消置顶" : "置顶"}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  void navigator.clipboard.writeText(memo.content);
                  toast.success("已复制 Markdown");
                }}
              >
                <Copy className="size-3.5" /> 复制 Markdown
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void onUpdate(memo.id, { archived: !memo.archived })}>
                {memo.archived ? (
                  <ArchiveRestore className="size-3.5" />
                ) : (
                  <Archive className="size-3.5" />
                )}
                {memo.archived ? "恢复" : "归档"}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem destructive onSelect={() => onRequestDelete(memo.id)}>
                <Trash2 className="size-3.5" /> 删除
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <MemoMarkdown
        content={memo.content}
        activeTag={activeTag}
        onTagClick={onToggleTag}
      />

      {memo.attachments.length > 0 ? (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
          {memo.attachments.map((att) => (
            <button
              key={att.id}
              type="button"
              onClick={() => onOpenLightbox(att.url)}
              className="group aspect-video overflow-hidden rounded-xl border border-line bg-surface-2"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={att.url}
                alt={att.filename}
                loading="lazy"
                decoding="async"
                className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            </button>
          ))}
        </div>
      ) : null}

      {extraTags.length > 0 || memo.relations.length > 0 ? (
        <footer className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-2.5">
          {extraTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => onToggleTag(tag)}
              className={cn(
                "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium transition-colors",
                activeTag === tag
                  ? "border-[color-mix(in_srgb,var(--section)_55%,transparent)] bg-[color-mix(in_srgb,var(--section)_20%,transparent)] text-[var(--section)]"
                  : "border-[color-mix(in_srgb,var(--section)_24%,transparent)] bg-[color-mix(in_srgb,var(--section)_10%,transparent)] text-[var(--section)] hover:bg-[color-mix(in_srgb,var(--section)_18%,transparent)]",
              )}
            >
              <span className="mr-0.5 opacity-65">#</span>
              {tag}
            </button>
          ))}
          {memo.relations.map((rel) => (
            <span
              key={`${rel.id}-${rel.direction}`}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-xs text-muted"
            >
              <Link2 className="size-3" />
              <span className="max-w-[180px] truncate">{rel.preview || rel.relatedMemoId}</span>
              <button
                type="button"
                onClick={() => void onRemoveRelation(memo.id, rel.relatedMemoId)}
                className="ml-0.5 hover:text-[var(--apple-red)]"
                aria-label="移除关联"
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
        </footer>
      ) : null}
    </article>
  );
});

function FilterPill({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <button
      type="button"
      onClick={onClear}
      className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface-2 px-2.5 py-0.5 text-ink"
    >
      <span>{label}</span>
      <X className="size-3 text-muted" />
    </button>
  );
}
