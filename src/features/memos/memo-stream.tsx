"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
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
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { EmptyState } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { entryDetailHref, sectionOf } from "@/lib/media";
import { cn, formatRelative } from "@/lib/utils";
import { MemoComposer } from "./memo-composer";
import { MemoSidebar } from "./memo-sidebar";
import { serializeMemo, type MemoItem, type MemoStatsData } from "./types";

export function MemoStream({
  initialMemos,
  initialTotal,
  initialStats,
}: {
  initialMemos: MemoItem[];
  initialTotal: number;
  initialStats: MemoStatsData;
}) {
  const router = useRouter();
  const [memos, setMemos] = useState<MemoItem[]>(initialMemos);
  const [total, setTotal] = useState(initialTotal);
  const [stats, setStats] = useState<MemoStatsData>(initialStats);
  const [loading, setLoading] = useState(false);

  const [query, setQuery] = useState("");
  const [activeTag, setActiveTag] = useState("");
  const [activeDate, setActiveDate] = useState("");
  const [hasAttachments, setHasAttachments] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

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
        }
        setStats(nextStats);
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

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    const timer = setTimeout(() => {
      void reloadAll();
    }, 180);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTag, activeDate, hasAttachments, showArchived, query]);

  async function handleCreate(payload: { content: string; attachmentIds: string[] }) {
    await apiFetch("/api/memos", {
      method: "POST",
      ...jsonBody({ content: payload.content, attachmentIds: payload.attachmentIds }),
    });
    toast.success("已发布 Memo");
    await reloadAll({ archived: false });
    setShowArchived(false);
    router.refresh();
  }

  async function handleUpdate(id: string, patch: Record<string, unknown>) {
    await apiFetch(`/api/memos/${id}`, {
      method: "PATCH",
      ...jsonBody(patch),
    });
    setEditingId(null);
    await reloadAll();
    router.refresh();
  }

  async function handleDelete(id: string) {
    setDeleting(true);
    try {
      await apiFetch(`/api/memos/${id}`, { method: "DELETE" });
      toast.success("Memo 已删除");
      setConfirmDeleteId(null);
      await reloadAll();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  }

  async function handleAddRelation(memoId: string, relatedMemoId: string) {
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
  }

  async function handleRemoveRelation(memoId: string, relatedMemoId: string) {
    await apiFetch(`/api/memos/${memoId}/relations?relatedMemoId=${encodeURIComponent(relatedMemoId)}`, {
      method: "DELETE",
    });
    await reloadAll();
  }

  return (
    <div data-section="memos" className="fade-up space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow">MEMOS · STREAM</p>
          <h1 className="display mt-1.5 text-3xl leading-[1.1] sm:text-[2.5rem]">Memos 笔记</h1>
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
              {memos.map((memo) => {
                if (editingId === memo.id) {
                  return (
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
                  );
                }

                const otherMemos = memos.filter(
                  (m) =>
                    m.id !== memo.id &&
                    !memo.relations.some((r) => r.relatedMemoId === m.id),
                );

                return (
                  <article
                    key={memo.id}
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
                        <Popover>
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
                                {otherMemos.slice(0, 10).map((target) => (
                                  <button
                                    key={target.id}
                                    type="button"
                                    onClick={() => void handleAddRelation(memo.id, target.id)}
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
                            <DropdownMenuItem onSelect={() => setEditingId(memo.id)}>
                              <Pencil className="size-3.5" /> 编辑
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => void handleUpdate(memo.id, { pinned: !memo.pinned })}>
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
                            <DropdownMenuItem onSelect={() => void handleUpdate(memo.id, { archived: !memo.archived })}>
                              {memo.archived ? (
                                <ArchiveRestore className="size-3.5" />
                              ) : (
                                <Archive className="size-3.5" />
                              )}
                              {memo.archived ? "恢复" : "归档"}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem destructive onSelect={() => setConfirmDeleteId(memo.id)}>
                              <Trash2 className="size-3.5" /> 删除
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </header>

                    <div className="markdown break-words">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{memo.content}</ReactMarkdown>
                    </div>

                    {memo.attachments.length > 0 ? (
                      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                        {memo.attachments.map((att) => (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() => setLightboxUrl(att.url)}
                            className="group aspect-video overflow-hidden rounded-xl border border-line bg-surface-2"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={att.url}
                              alt={att.filename}
                              className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          </button>
                        ))}
                      </div>
                    ) : null}

                    {memo.tags.length > 0 || memo.relations.length > 0 ? (
                      <footer className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-2.5">
                        {memo.tags.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => setActiveTag(activeTag === tag ? "" : tag)}
                            className="rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-xs text-ink-soft transition-colors hover:border-line-strong hover:text-[var(--accent)]"
                          >
                            #{tag}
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
                              onClick={() => void handleRemoveRelation(memo.id, rel.relatedMemoId)}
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
              })}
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
        open={Boolean(lightboxUrl)}
        onOpenChange={(open) => {
          if (!open) setLightboxUrl(null);
        }}
      >
        <DialogContent className="max-w-4xl p-3" accessibilityTitle="图片预览">
          {lightboxUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={lightboxUrl} alt="图片预览" className="max-h-[80vh] w-full rounded-xl object-contain" />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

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
