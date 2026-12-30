"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, FolderPlus, Loader2, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Cover } from "@/components/media/cover";
import { imageSrc } from "@/lib/images";
import { EntryCard } from "@/components/media/entry-card";
import { Button } from "@/components/ui/button";
import { useContextMenu } from "@/components/ui/context-menu";
import { ConfirmDialog, Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/ui/skeleton";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { formatDate } from "@/lib/utils";
import type { LibraryEntry } from "@/lib/library";
import type { MediaType } from "@/db/schema";

interface CollectionSummary {
  id: string;
  name: string;
  description?: string | null;
  count: number;
  updatedAt: string;
  covers?: string[];
}

export function CollectionsView({ collections }: { collections: CollectionSummary[] }) {
  const router = useRouter();
  const { openContextMenu } = useContextMenu();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [deletingCollection, setDeletingCollection] = useState<CollectionSummary | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  async function create() {
    setBusy(true);
    try {
      const created = await apiFetch<{ id: string }>("/api/collections", {
        method: "POST",
        ...jsonBody({ name, description }),
      });
      toast.success("片单已创建");
      setOpen(false);
      setName("");
      setDescription("");
      router.push(`/archive/collections/${created.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "创建失败");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setDeleteBusy(true);
    try {
      await apiFetch(`/api/collections/${id}`, { method: "DELETE" });
      toast.success("片单已删除");
      setDeletingCollection(null);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="fade-up space-y-8">
      <header className="flex items-end justify-between gap-4 border-b border-line pb-6">
        <div>
          <h1 className="display text-3xl leading-[1.1] sm:text-[2.5rem]">片单</h1>
          <p className="mt-2 text-[15px] text-muted">把散落的作品收进一个有名字的集合，例如「2026 年度最佳」。</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="accent">
              <FolderPlus className="size-3.5" /> 新建片单
            </Button>
          </DialogTrigger>
          <DialogContent title="新建片单" description="给这个集合一个名字，之后可以往里面添加条目。">
            <div className="space-y-1.5">
              <Label>名称</Label>
              <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="2026 年度最佳" />
            </div>
            <div className="space-y-1.5">
              <Label>描述（可选）</Label>
              <Textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className="min-h-20"
                placeholder="为什么它们值得被放在一起？"
              />
            </div>
            <div className="flex justify-end">
              <Button onClick={create} disabled={busy || !name.trim()}>
                {busy ? "创建中…" : "创建"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </header>

      {collections.length === 0 ? (
        <EmptyState
          icon={<FolderPlus className="size-8" />}
          title="还没有片单"
          description="建一个「2026 年度最佳」，或者把想重看的作品放在一起。"
          action={
            <Button size="sm" className="mt-2" onClick={() => setOpen(true)}>
              <Plus className="size-3.5" /> 新建第一个片单
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {collections.map((collection) => (
            <div
              key={collection.id}
              onContextMenu={(e) => {
                openContextMenu(e, {
                  title: collection.name,
                  subtitle: `${collection.count} 个条目`,
                  items: [
                    {
                      type: "item",
                      label: "打开片单",
                      icon: <ArrowUpRight />,
                      onSelect: () => router.push(`/archive/collections/${collection.id}`),
                    },
                    { type: "separator" },
                    {
                      type: "item",
                      label: "删除片单",
                      icon: <Trash2 />,
                      danger: true,
                      onSelect: () => setDeletingCollection(collection),
                    },
                  ],
                });
              }}
              className="group relative overflow-hidden rounded-2xl border border-line bg-surface/40 transition-colors hover:border-line-strong"
            >
              <Link href={`/archive/collections/${collection.id}`} className="block">
                <div className="flex gap-1.5 px-5 pt-5">
                  {Array.from({ length: 4 }).map((_, index) => {
                    const cover = collection.covers?.[index];
                    return (
                      <div
                        key={index}
                        className="aspect-[2/3] flex-1 overflow-hidden rounded-md border border-line bg-surface-2"
                        style={
                          cover
                            ? undefined
                            : {
                                background:
                                  "linear-gradient(150deg, color-mix(in srgb, var(--accent) 12%, var(--surface-2)), var(--surface-2))",
                              }
                        }
                      >
                        {cover ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={imageSrc(cover)} alt="" loading="lazy" className="size-full object-cover" />
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                <div className="p-5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-muted">
                      {collection.count} 个条目
                    </span>
                    <span className="font-mono text-xs text-muted/75">{formatDate(collection.updatedAt)}</span>
                  </div>
                  <p className="display mt-3 text-xl leading-snug">{collection.name}</p>
                  <p className="mt-1.5 line-clamp-2 min-h-8 text-[13px] leading-relaxed text-muted">
                    {collection.description || "没有描述"}
                  </p>
                </div>
              </Link>
              <button
                onClick={() => setDeletingCollection(collection)}
                className="absolute right-4 top-4 rounded p-1 text-muted/0 transition-colors group-hover:text-muted/60 hover:!text-rose-400"
                aria-label="删除片单"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingCollection)}
        onOpenChange={(next) => {
          if (!next && !deleteBusy) setDeletingCollection(null);
        }}
        title={deletingCollection ? `确认删除片单「${deletingCollection.name}」？` : "确认删除片单？"}
        description="仅删除片单集合本身，不会删除片单内的作品档案。"
        loading={deleteBusy}
        onConfirm={() => deletingCollection && void remove(deletingCollection.id)}
      />
    </div>
  );
}

export function CollectionDetail({
  collection,
  initialEntries,
}: {
  collection: { id: string; name: string; description?: string | null };
  initialEntries?: LibraryEntry[];
}) {
  const router = useRouter();
  const [entries, setEntries] = useState<LibraryEntry[]>(initialEntries ?? []);
  const [loading, setLoading] = useState(initialEntries === undefined);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LibraryEntry[]>([]);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (initialEntries !== undefined) return;
    apiFetch<{ entries: LibraryEntry[] }>(`/api/collections/${collection.id}`)
      .then((data) => setEntries(data.entries))
      .catch((error) => toast.error(error instanceof Error ? error.message : "加载失败"))
      .finally(() => setLoading(false));
  }, [collection.id, initialEntries]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await apiFetch<LibraryEntry[]>(
          `/api/entries?q=${encodeURIComponent(query)}&pageSize=12`,
        );
        setResults(data);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, open]);

  async function add(entryId: string) {
    setBusy(entryId);
    try {
      await apiFetch(`/api/collections/${collection.id}/entries`, {
        method: "POST",
        ...jsonBody({ entryId, action: "add" }),
      });
      toast.success("已加入片单");
      setOpen(false);
      router.refresh();
      const data = await apiFetch<{ entries: LibraryEntry[] }>(`/api/collections/${collection.id}`);
      setEntries(data.entries);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加失败");
    } finally {
      setBusy(null);
    }
  }

  async function remove(entryId: string) {
    setBusy(entryId);
    try {
      await apiFetch(`/api/collections/${collection.id}/entries`, {
        method: "POST",
        ...jsonBody({ entryId, action: "remove" }),
      });
      setEntries((list) => list.filter((entry) => entry.entry.id !== entryId));
      toast.success("已从片单移除");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "移除失败");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fade-up space-y-8">
      <header className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link href="/archive/collections" className="text-xs font-medium text-muted hover:text-ink">
            ← 片单
          </Link>
          <h1 className="display mt-2 text-3xl leading-[1.1] sm:text-[2.5rem]">{collection.name}</h1>
          <p className="mt-2 max-w-xl text-sm text-muted">{collection.description || "没有描述"} · {entries.length} 个条目</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="accent">
              <Plus className="size-3.5" /> 添加条目
            </Button>
          </DialogTrigger>
          <DialogContent title="添加到片单" description="从你的库里搜索条目。">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
              <Input
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索标题…"
                className="pl-8"
              />
            </div>
            <div className="max-h-[45vh] space-y-1 overflow-y-auto">
              {searching ? (
                <p className="py-6 text-center text-xs text-muted">搜索中…</p>
              ) : results.length ? (
                results.map((entry) => (
                  <button
                    key={entry.entry.id}
                    onClick={() => add(entry.entry.id)}
                    disabled={busy === entry.entry.id}
                    className="flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-surface-2"
                  >
                    <Cover
                      src={entry.item.coverUrl}
                      title={entry.item.title}
                      type={entry.item.type as MediaType}
                      className="h-12 w-8 shrink-0 rounded"
                      sizes="32px"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{entry.item.title}</span>
                      <span className="block text-xs text-muted">{entry.item.year ?? ""}</span>
                    </span>
                    {busy === entry.entry.id ? (
                      <Loader2 className="size-3.5 animate-spin text-muted" />
                    ) : (
                      <Plus className="size-3.5 text-muted" />
                    )}
                  </button>
                ))
              ) : (
                <p className="py-6 text-center text-xs text-muted">没有匹配的条目</p>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </header>

      {loading ? (
        <p className="py-20 text-center text-sm text-muted">加载中…</p>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<FolderPlus className="size-8" />}
          title="片单还是空的"
          description="从你的库里挑几部作品放进来。"
        />
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
          {entries.map((entry) => (
            <div key={entry.entry.id} className="group relative">
              <EntryCard
                entry={entry}
                onRemoveFromCollection={() => void remove(entry.entry.id)}
              />
              <button
                onClick={() => remove(entry.entry.id)}
                disabled={busy === entry.entry.id}
                className="absolute -right-1 -top-1 z-10 grid size-6 place-items-center rounded-full border border-line bg-bg/90 text-muted opacity-0 backdrop-blur transition-opacity group-hover:opacity-100 hover:text-rose-400"
                aria-label="从片单移除"
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
