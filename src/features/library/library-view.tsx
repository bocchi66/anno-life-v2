"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LayoutGrid, List, ListChecks, Plus, RotateCcw, Search, SlidersHorizontal, Trash2, X, Heart, HeartOff, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { EntryCard, EntryRow } from "@/components/media/entry-card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import { SECTIONS, TYPE_META, type SectionKey } from "@/lib/media";
import type { LibraryEntry } from "@/lib/library";
import type { EntryStatus, MediaType } from "@/db/schema";

const SORT_OPTIONS = [
  { value: "updated", label: "最近更新" },
  { value: "added", label: "添加时间" },
  { value: "finished", label: "完成时间" },
  { value: "rating", label: "评分最高" },
  { value: "time", label: "时长最长" },
  { value: "release", label: "发行时间" },
  { value: "title", label: "标题 A–Z" },
];

export function LibraryView({
  sectionKey,
  entries,
  total,
  page,
  pageSize,
  years,
  countries,
  genres,
  ratings,
  typeOptions,
}: {
  sectionKey: SectionKey;
  entries: LibraryEntry[];
  total: number;
  page: number;
  pageSize: number;
  years: number[];
  countries: Array<{ name: string; value: number }>;
  genres: Array<{ name: string; value: number }>;
  ratings: Array<{ value: number; count: number }>;
  typeOptions: Array<{ value: MediaType; label: string }>;
}) {
  const section = SECTIONS[sectionKey];
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState<EntryStatus>("in_progress");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const firstRender = useRef(true);

  const status = params.get("status") ?? "";
  const year = params.get("year") ?? "";
  const country = params.get("country") ?? "";
  const genre = params.get("genre") ?? "";
  const rating = params.get("rating") ?? "";
  const sort = params.get("sort") ?? "updated";
  const view = params.get("view") === "list" ? "list" : "grid";
  const mediaType = params.get("type") ?? "";

  const update = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (!value) next.delete(key);
        else next.set(key, value);
      }
      if (!("page" in patch)) next.delete("page");
      startTransition(() => {
        router.replace(`${pathname}?${next.toString()}`, { scroll: false });
      });
    },
    [params, pathname, router],
  );

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      if ((params.get("q") ?? "") !== query) update({ q: query || null });
    }, 350);
    return () => clearTimeout(timer);
  }, [query, params, update]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasFilters = Boolean(status || year || country || genre || rating || mediaType || params.get("q"));
  const showTypeTabs = typeOptions.length > 1;
  const allSelected = entries.length > 0 && selectedIds.size === entries.length;

  useEffect(() => {
    setSelectedIds((previous) => {
      const visible = new Set(entries.map((entry) => entry.entry.id));
      const next = new Set([...previous].filter((id) => visible.has(id)));
      return next.size === previous.size ? previous : next;
    });
  }, [entries]);

  useEffect(() => {
    setSelectedIds(new Set());
    setConfirmDelete(false);
  }, [status, year, country, genre, rating, sort, mediaType, page]);

  useEffect(() => {
    setSelecting(false);
    setSelectedIds(new Set());
    setConfirmDelete(false);
    if (!section.statuses.includes(bulkStatus)) {
      setBulkStatus(section.statuses.includes("in_progress") ? "in_progress" : section.statuses[0]);
    }
  }, [sectionKey]); // eslint-disable-line react-hooks/exhaustive-deps

  function toggleSelecting() {
    setSelecting((value) => !value);
    setSelectedIds(new Set());
    setConfirmDelete(false);
  }

  function toggleOne(id: string) {
    setConfirmDelete(false);
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setConfirmDelete(false);
    setSelectedIds(allSelected ? new Set() : new Set(entries.map((entry) => entry.entry.id)));
  }

  async function pollRefresh(runId: string) {
    for (let attempt = 0; attempt < 240; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      try {
        const run = await apiFetch<{
          status: string;
          error?: string | null;
          stats?: { refreshed?: number; failed?: number };
        }>(`/api/sync-runs/${runId}`);
        if (run.status === "running" || run.status === "queued") continue;
        if (run.status === "success") {
          toast.success(`元数据刷新完成：${run.stats?.refreshed ?? 0} 个条目`);
        } else if (run.status === "partial") {
          toast.warning(`元数据刷新完成，${run.stats?.failed ?? 0} 个失败`);
        } else {
          toast.error(run.error ?? "元数据刷新失败");
        }
        return;
      } catch {
        // keep polling through transient network errors
      }
    }
    toast.info("刷新仍在后台进行，稍后刷新页面查看结果");
  }

  async function runBulk(
    action: "delete" | "status" | "favorite" | "refresh",
    extra?: { status?: EntryStatus; favorite?: boolean },
  ) {
    if (!selectedIds.size || bulkBusy) return;
    setBulkBusy(true);
    try {
      const result = await apiFetch<{
        updated?: number;
        queued?: number;
        syncRunId?: string;
      }>("/api/entries/bulk", {
        method: "POST",
        ...jsonBody({ ids: [...selectedIds], action, ...extra }),
      });
      if (action === "refresh") {
        if (!result.syncRunId) throw new Error("刷新任务创建失败");
        setRefreshing(true);
        toast.success(`已开始刷新 ${result.queued ?? 0} 个条目`);
        await pollRefresh(result.syncRunId);
        setSelecting(false);
        setSelectedIds(new Set());
        setConfirmDelete(false);
        router.refresh();
        return;
      }
      const updated = result.updated ?? 0;
      if (action === "delete") toast.success(`已删除 ${updated} 个条目`);
      else if (action === "status")
        toast.success(`已将 ${updated} 个条目设为${section.statusLabels[extra?.status ?? bulkStatus]}`);
      else toast.success(`${extra?.favorite ? "已收藏" : "已取消收藏"} ${updated} 个条目`);
      setSelecting(false);
      setSelectedIds(new Set());
      setConfirmDelete(false);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "批量操作失败");
    } finally {
      setBulkBusy(false);
      setRefreshing(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">{sectionKey.toUpperCase()} · LIBRARY</p>
          <h1 className="display mt-1.5 text-3xl leading-[1.1] sm:text-[2.5rem]">{section.label}</h1>
          <p className="mt-2 text-sm text-muted">
            {section.description}
            <span className="ml-2 font-mono text-xs tabular-nums text-muted/75">{total} 条记录</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href="/archive/timeline">时间线</Link>
          </Button>
          <Button asChild size="sm" variant="accent" className="!text-white">
            <Link href={`/archive/search?type=${typeOptions[0]?.value ?? section.types[0]}`}>
              <Plus className="size-3.5" />
              添加{section.singular}
            </Link>
          </Button>
        </div>
      </header>

      {showTypeTabs ? (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line pb-3">
          <TabButton active={!mediaType} onClick={() => update({ type: null })}>
            全部
          </TabButton>
          {typeOptions.map((option) => (
            <TabButton
              key={option.value}
              active={mediaType === option.value}
              onClick={() => update({ type: option.value })}
            >
              {option.label}
            </TabButton>
          ))}
        </div>
      ) : null}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1 sm:max-w-[260px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={`搜索${section.label}…`}
              className="h-9 pl-8"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              onClick={() => update({ status: null })}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-xs transition-colors",
                !status
                  ? "border-line-strong bg-surface-2 text-ink"
                  : "border-line text-muted hover:text-ink",
              )}
            >
              全部
            </button>
            {section.statuses.map((option) => (
              <button
                key={option}
                onClick={() => update({ status: status === option ? null : (option as EntryStatus) })}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1 text-xs transition-colors",
                  status === option
                    ? "border-[color-mix(in_srgb,var(--section)_45%,transparent)] bg-[color-mix(in_srgb,var(--section)_12%,transparent)] text-[var(--section)]"
                    : "border-line text-muted hover:text-ink",
                )}
              >
                {section.statusLabels[option]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SlidersHorizontal className="size-3.5 text-muted" />
          {years.length > 1 ? (
            <Select
              value={year}
              onChange={(value) => update({ year: value || null })}
              size="sm"
              className="w-[108px]"
              aria-label="按年份筛选"
              options={[
                { value: "", label: "全部年份" },
                ...years.map((value) => ({ value: String(value), label: String(value) })),
              ]}
            />
          ) : null}
          {genres.length ? (
            <Select
              value={genre}
              onChange={(value) => update({ genre: value || null })}
              size="sm"
              className="w-[128px]"
              aria-label="按类型筛选"
              options={[
                { value: "", label: "全部类型" },
                ...genres.map((item) => ({
                  value: item.name,
                  label: `${item.name} (${item.value})`,
                })),
              ]}
            />
          ) : null}
          {countries.length ? (
            <Select
              value={country}
              onChange={(value) => update({ country: value || null })}
              size="sm"
              className="w-[120px]"
              aria-label="按国家筛选"
              options={[
                { value: "", label: "全部国家" },
                ...countries.map((item) => ({
                  value: item.name,
                  label: `${countryLabel(item.name)} (${item.value})`,
                })),
              ]}
            />
          ) : null}
          <Select
            value={rating}
            onChange={(value) => update({ rating: value || null })}
            size="sm"
            className="w-[124px]"
            aria-label="按评分筛选"
            options={[
              { value: "", label: "全部评分" },
              ...ratings.map((item) => ({
                value: String(item.value),
                label: `${item.value} 分 (${item.count})`,
              })),
              { value: "unrated", label: "未评分" },
            ]}
          />
          <Select
            value={sort}
            onChange={(value) => update({ sort: value })}
            size="sm"
            className="w-[112px]"
            aria-label="排序方式"
            options={SORT_OPTIONS}
          />
          <Button
            size="sm"
            variant={selecting ? "subtle" : "outline"}
            onClick={toggleSelecting}
            aria-pressed={selecting}
            className="h-8"
          >
            <ListChecks className="size-3.5" />
            {selecting ? "退出多选" : "多选"}
          </Button>
          <div className="flex overflow-hidden rounded-lg border border-line">
            <button
              onClick={() => update({ view: null })}
              aria-label="网格视图"
              className={cn("grid size-8 place-items-center", view === "grid" ? "bg-surface-2 text-ink" : "text-muted")}
            >
              <LayoutGrid className="size-3.5" />
            </button>
            <button
              onClick={() => update({ view: "list" })}
              aria-label="列表视图"
              className={cn("grid size-8 place-items-center", view === "list" ? "bg-surface-2 text-ink" : "text-muted")}
            >
              <List className="size-3.5" />
            </button>
          </div>
          {hasFilters ? (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                setQuery("");
                startTransition(() => router.replace(pathname, { scroll: false }));
              }}
              aria-label="清除筛选"
            >
              <RotateCcw className="size-3.5" />
            </Button>
          ) : null}
        </div>
      </div>

      {selecting ? (
        <div className="sticky top-2 z-30 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface/95 p-2.5 shadow-lg backdrop-blur">
          <span className="flex items-center gap-1.5 text-xs text-muted">
            <ListChecks className="size-3.5" />
            已选 <strong className="font-mono text-ink">{selectedIds.size}</strong> 项
          </span>
          <Button size="sm" variant="ghost" onClick={toggleAll}>
            {allSelected ? "取消全选" : "全选本页"}
          </Button>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Select
              value={bulkStatus}
              onChange={(value) => setBulkStatus(value as EntryStatus)}
              size="sm"
              className="w-[104px]"
              aria-label="批量修改状态"
              options={section.statuses.map((option) => ({
                value: option,
                label: section.statusLabels[option],
              }))}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={!selectedIds.size || bulkBusy}
              onClick={() => runBulk("status", { status: bulkStatus })}
            >
              应用状态
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!selectedIds.size || bulkBusy}
              onClick={() => runBulk("refresh")}
            >
              <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
              {refreshing ? "刷新中…" : "刷新元数据"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!selectedIds.size || bulkBusy}
              onClick={() => runBulk("favorite", { favorite: true })}
            >
              <Heart className="size-3.5" />
              收藏
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!selectedIds.size || bulkBusy}
              onClick={() => runBulk("favorite", { favorite: false })}
            >
              <HeartOff className="size-3.5" />
              取消收藏
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={!selectedIds.size || bulkBusy}
              onClick={() => {
                if (!confirmDelete) {
                  setConfirmDelete(true);
                  return;
                }
                void runBulk("delete");
              }}
            >
              <Trash2 className="size-3.5" />
              {confirmDelete ? `确认删除 ${selectedIds.size} 项` : "删除"}
            </Button>
            <Button size="sm" variant="ghost" onClick={toggleSelecting} aria-label="退出多选">
              <X className="size-3.5" />
            </Button>
          </div>
          {confirmDelete ? (
            <p className="w-full text-xs text-rose-300/80">再次点击「确认删除」将永久删除所选条目及其记录，无法恢复。</p>
          ) : null}
        </div>
      ) : null}

      {entries.length === 0 ? (
        <EmptyState
          title={hasFilters ? "没有匹配的条目" : `还没有${section.singular}`}
          description={
            hasFilters
              ? "试试更换筛选条件，或者清除筛选。"
              : "从外部数据源一键添加，或手动创建一条记录。"
          }
          action={
            <div className="mt-2 flex gap-2">
              <Button asChild size="sm">
                <Link href={`/archive/search?type=${typeOptions[0]?.value ?? section.types[0]}`}>
                  <Plus className="size-3.5" /> 添加{section.singular}
                </Link>
              </Button>
              {hasFilters ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setQuery("");
                    startTransition(() => router.replace(pathname, { scroll: false }));
                  }}
                >
                  清除筛选
                </Button>
              ) : null}
            </div>
          }
        />
      ) : view === "grid" ? (
        <div
          className={cn(
            "grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6",
            pending && "opacity-60",
          )}
        >
          {entries.map((entry) => (
            <EntryCard
              key={entry.entry.id}
              entry={entry}
              selectable={selecting}
              selected={selectedIds.has(entry.entry.id)}
              onToggle={() => toggleOne(entry.entry.id)}
            />
          ))}
        </div>
      ) : (
        <div className={cn("rounded-xl border border-line bg-surface/40", pending && "opacity-60")}>
          {entries.map((entry) => (
            <EntryRow
              key={entry.entry.id}
              entry={entry}
              selectable={selecting}
              selected={selectedIds.has(entry.entry.id)}
              onToggle={() => toggleOne(entry.entry.id)}
            />
          ))}
        </div>
      )}

      {totalPages > 1 ? (
        <div className="flex items-center justify-center gap-2 pt-2">
          <Button
            asChild
            size="sm"
            variant="outline"
            disabled={page <= 1}
            className={page <= 1 ? "pointer-events-none opacity-40" : ""}
          >
            <Link href={`${pathname}?${pageHref(params, page - 1)}`}>上一页</Link>
          </Button>
          <span className="px-3 font-mono text-xs tabular-nums text-muted">
            {page} / {totalPages}
          </span>
          <Button
            asChild
            size="sm"
            variant="outline"
            disabled={page >= totalPages}
            className={page >= totalPages ? "pointer-events-none opacity-40" : ""}
          >
            <Link href={`${pathname}?${pageHref(params, page + 1)}`}>下一页</Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function pageHref(params: URLSearchParams, page: number) {
  const next = new URLSearchParams(params.toString());
  if (page <= 1) next.delete("page");
  else next.set("page", String(page));
  return next.toString();
}

const regionNames = (() => {
  try {
    return new Intl.DisplayNames(["zh-CN"], { type: "region" });
  } catch {
    return null;
  }
})();

/** Stored countries are Chinese names from Bangumi or ISO codes from TMDB. */
function countryLabel(value: string) {
  if (regionNames && /^[A-Za-z]{2}$/.test(value)) {
    const label = regionNames.of(value.toUpperCase());
    if (label && label !== value) return label;
  }
  return value;
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "rounded-md px-2.5 py-1 text-xs transition-colors",
        active
          ? "bg-[color-mix(in_srgb,var(--section)_14%,transparent)] font-medium text-[var(--section)]"
          : "text-muted hover:bg-surface-2 hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
