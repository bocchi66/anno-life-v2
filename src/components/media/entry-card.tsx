"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Check, Copy, Heart, HeartOff, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { EntryStatus } from "@/db/schema";
import { Cover } from "@/components/media/cover";
import { Rating } from "@/components/media/rating";
import { StatusSelect } from "@/components/media/status";
import { EpisodePlusButton, FavoriteButton } from "@/components/media/quick-actions";
import { useContextMenu } from "@/components/ui/context-menu";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { TYPE_META, entryDetailHref, isBookType, sectionOf } from "@/lib/media";
import { cn, formatHours } from "@/lib/utils";
import type { LibraryEntry } from "@/lib/library";

function steamSources(item: LibraryEntry["item"]) {
  const meta = item.metadata as { steamAppid?: number } | null;
  const appid = meta?.steamAppid;
  if (!appid) return [item.coverUrl];
  return [
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/library_600x900.jpg`,
    item.coverUrl,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`,
  ];
}

export function coverSourcesFor(item: LibraryEntry["item"]) {
  if (item.type === "game") return steamSources(item);
  return [item.coverUrl];
}

function useEntryContextActions({
  entry,
  selectable,
  selected,
  onToggle,
  onRemoveFromCollection,
}: {
  entry: LibraryEntry;
  selectable: boolean;
  selected: boolean;
  onToggle?: () => void;
  onRemoveFromCollection?: () => void;
}) {
  const router = useRouter();
  const { openContextMenu } = useContextMenu();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const { item, entry: record } = entry;
  const section = sectionOf(item.type);
  const href = entryDetailHref(section.key, item.id);

  async function patchEntry(patch: { favorite?: boolean; status?: EntryStatus }, successMsg: string) {
    try {
      await apiFetch(`/api/entries/${record.id}`, {
        method: "PATCH",
        ...jsonBody(patch),
      });
      toast.success(successMsg);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新失败");
    }
  }

  async function confirmRemoveEntry() {
    if (deleting) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/entries/${record.id}`, { method: "DELETE" });
      setConfirmDelete(false);
      toast.success(`已删除「${item.title}」`);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  }

  function handleContextMenu(event: React.MouseEvent) {
    openContextMenu(event, {
      title: item.title,
      subtitle: `${TYPE_META[item.type].label}${item.year ? ` · ${item.year}` : ""}`,
      items: [
        {
          type: "item",
          label: "打开详情页",
          icon: <ArrowUpRight />,
          onSelect: () => router.push(href),
        },
        ...(selectable && onToggle
          ? [
              {
                type: "item" as const,
                label: selected ? "取消选择" : "选择此项",
                icon: <Check />,
                onSelect: onToggle,
              },
            ]
          : []),
        {
          type: "item",
          label: record.favorite ? "取消收藏" : "加入收藏",
          icon: record.favorite ? <HeartOff /> : <Heart />,
          onSelect: () =>
            void patchEntry(
              { favorite: !record.favorite },
              record.favorite ? "已取消收藏" : "已加入收藏",
            ),
        },
        {
          type: "pills",
          label: "状态切换",
          options: section.statuses.map((st) => ({
            value: st,
            label: section.statusLabels[st] ?? st,
            active: record.status === st,
            onSelect: () => {
              if (record.status !== st) {
                void patchEntry({ status: st }, `已设为「${section.statusLabels[st] ?? st}」`);
              }
            },
          })),
        },
        ...(onRemoveFromCollection
          ? [
              {
                type: "item" as const,
                label: "从片单移除",
                icon: <X />,
                onSelect: onRemoveFromCollection,
              },
            ]
          : []),
        {
          type: "item",
          label: "复制标题",
          icon: <Copy />,
          onSelect: () => {
            void navigator.clipboard.writeText(item.title);
            toast.success("已复制作品标题");
          },
        },
        { type: "separator" },
        {
          type: "item",
          label: "删除档案",
          icon: <Trash2 />,
          danger: true,
          onSelect: () => setConfirmDelete(true),
        },
      ],
    });
  }

  const deleteDialog = confirmDelete ? (
    <ConfirmDialog
      open={confirmDelete}
      onOpenChange={(open) => {
        if (!open && !deleting) setConfirmDelete(false);
      }}
      title={`确认删除档案「${item.title}」？`}
      description="删除后该条目的评分、进度与观影/阅读日志会一并移除。"
      loading={deleting}
      onConfirm={() => void confirmRemoveEntry()}
    />
  ) : null;

  return { handleContextMenu, deleteDialog };
}

export function EntryCard({
  entry,
  selectable = false,
  selected = false,
  onToggle,
  onRemoveFromCollection,
}: {
  entry: LibraryEntry;
  selectable?: boolean;
  selected?: boolean;
  onToggle?: () => void;
  onRemoveFromCollection?: () => void;
}) {
  const { item, entry: record, videoDetail, bookDetail, gameDetail } = entry;
  const section = sectionOf(item.type);
  const href = entryDetailHref(section.key, item.id);
  const total = record.progressTotal ?? videoDetail?.episodesCount ?? bookDetail?.pageCount ?? null;
  const progressPct =
    record.progress && total ? Math.min(100, Math.round((record.progress / total) * 100)) : null;
  const { handleContextMenu, deleteDialog } = useEntryContextActions({
    entry,
    selectable,
    selected,
    onToggle,
    onRemoveFromCollection,
  });

  return (
    <>
      <article onContextMenu={handleContextMenu} className="group relative min-w-0">
      {selectable ? (
        <>
          <button
            type="button"
            onClick={onToggle}
            aria-pressed={selected}
            aria-label={`${selected ? "取消选择" : "选择"}${item.title}`}
            className="absolute inset-0 z-20 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--section)]"
          />
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute right-2 top-2 z-30 grid size-6 place-items-center rounded-md border backdrop-blur transition-colors",
              selected
                ? "border-transparent bg-[var(--section)] text-[#0a0a0b]"
                : "border-white/30 bg-black/35 text-transparent",
            )}
          >
            <Check className="size-3.5" />
          </span>
        </>
      ) : null}
      <div className="relative">
        <Link href={href} className="block">
          <Cover
            sources={coverSourcesFor(item)}
            title={item.title}
            type={item.type}
            className={cn(
              "aspect-[2/3] w-full transition-transform duration-500 group-hover:-translate-y-1",
              selected && "ring-2 ring-[var(--section)] ring-offset-2 ring-offset-bg",
            )}
            imageClassName="transition-transform duration-700 group-hover:scale-[1.04]"
            sizes="(max-width: 640px) 45vw, (max-width: 1024px) 22vw, 15vw"
          />
        </Link>

        {!selectable ? (
          <div className="absolute left-2 top-2 flex flex-col items-start gap-1.5">
            <StatusSelect entryId={record.id} type={item.type} status={record.status} compact onImage />
          </div>
        ) : null}

        {!selectable ? (
          <div className="absolute right-2 top-2 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
            <FavoriteButton entryId={record.id} favorite={record.favorite} className="size-7" />
          </div>
        ) : null}

        {!selectable && (isBookType(item.type) || item.type === "game") ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 translate-y-1 bg-gradient-to-t from-black/80 via-black/25 to-transparent p-2 opacity-0 transition-all duration-300 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100">
            <div className="flex items-center justify-between">
              {isBookType(item.type) ? (
                <span className="rounded-full border border-line bg-surface/80 px-2 py-1 text-[11px] text-ink backdrop-blur">
                  {record.progress ?? 0}
                  {total ? ` / ${total}` : ""} 页
                </span>
              ) : null}
              {item.type === "game" && gameDetail?.achievementsTotal ? (
                <span className="rounded-full border border-line bg-surface/80 px-2 py-1 text-[11px] text-ink backdrop-blur">
                  {gameDetail.achievementsUnlocked ?? 0}/{gameDetail.achievementsTotal} 成就
                </span>
              ) : null}
            </div>
          </div>
        ) : null}

        {item.type !== "game" && progressPct !== null && record.status === "in_progress" ? (
          <div className="absolute inset-x-0 bottom-0 h-1.5 overflow-hidden rounded-b-lg bg-black/70 ring-1 ring-inset ring-white/15">
            <div
              className="h-full bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.75)]"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        ) : null}
      </div>

      <div className="mt-2.5 px-0.5">
        <Link href={href}>
          <h3 className="truncate text-sm font-medium leading-snug text-ink transition-colors group-hover:text-[var(--section)]">
            {item.title}
          </h3>
        </Link>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
          <span className="whitespace-nowrap">
            {item.year ? <span className="tabular-nums">{item.year}</span> : null}
            <span className="mx-1.5 text-muted/40">·</span>
            <span>{TYPE_META[item.type].label}</span>
            {item.type === "game" && record.totalTimeMin ? (
              <>
                <span className="mx-1.5 text-muted/40">·</span>
                <span className="tabular-nums">{formatHours(record.totalTimeMin)}</span>
              </>
            ) : null}
          </span>
          <Rating value={record.rating} size={11} className="ml-auto shrink-0" />
        </div>
      </div>
    </article>
      {deleteDialog}
    </>
  );
}

export function EntryRow({
  entry,
  selectable = false,
  selected = false,
  onToggle,
  onRemoveFromCollection,
}: {
  entry: LibraryEntry;
  selectable?: boolean;
  selected?: boolean;
  onToggle?: () => void;
  onRemoveFromCollection?: () => void;
}) {
  const { item, entry: record, videoDetail, bookDetail, gameDetail } = entry;
  const section = sectionOf(item.type);
  const href = entryDetailHref(section.key, item.id);
  const total = record.progressTotal ?? videoDetail?.episodesCount ?? bookDetail?.pageCount ?? null;
  const progressPct = record.progress && total ? Math.min(100, Math.round((record.progress / total) * 100)) : 0;
  const isVideo = item.type !== "game" && !isBookType(item.type);
  const { handleContextMenu, deleteDialog } = useEntryContextActions({
    entry,
    selectable,
    selected,
    onToggle,
    onRemoveFromCollection,
  });

  return (
    <>
      <div
        onContextMenu={handleContextMenu}
        className={cn(
          "group relative flex items-center gap-4 border-b border-line px-2 py-3 transition-colors hover:bg-surface-2/50",
          selected && "bg-[color-mix(in_srgb,var(--section)_8%,transparent)]",
        )}
      >
      {selectable ? (
        <button
          type="button"
          onClick={onToggle}
          aria-pressed={selected}
          aria-label={`${selected ? "取消选择" : "选择"}${item.title}`}
          className="absolute inset-0 z-20"
        />
      ) : null}
      {selectable ? (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none relative z-30 grid size-5 shrink-0 place-items-center rounded border transition-colors",
            selected
              ? "border-transparent bg-[var(--section)] text-[#0a0a0b]"
              : "border-line-strong bg-surface text-transparent",
          )}
        >
          <Check className="size-3.5" />
        </span>
      ) : null}
      <Link href={href} className="shrink-0">
        <Cover
          sources={coverSourcesFor(item)}
          title={item.title}
          type={item.type}
          className={cn("h-[64px] w-[46px] rounded-md", selected && "ring-2 ring-[var(--section)] ring-offset-2 ring-offset-bg")}
          sizes="46px"
        />
      </Link>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <Link href={href} className="truncate text-sm font-medium transition-colors group-hover:text-[var(--section)]">
            {item.title}
          </Link>
          {record.favorite ? <span className="text-rose-400">♥</span> : null}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span>{TYPE_META[item.type].label}</span>
          {item.year ? <span className="tabular-nums">{item.year}</span> : null}
          {record.totalTimeMin ? <span className="tabular-nums">{formatHours(record.totalTimeMin)}</span> : null}
          {gameDetail?.achievementsTotal ? (
            <span>
              成就 {gameDetail.achievementsUnlocked ?? 0}/{gameDetail.achievementsTotal}
            </span>
          ) : null}
          {record.updatedAt ? <span className="text-muted/60">{new Date(record.updatedAt).toLocaleDateString("zh-CN")}</span> : null}
        </div>
        {record.status === "in_progress" && total ? (
          <div className="mt-2 flex items-center gap-2">
            <Progress value={record.progress} max={total} className="h-1.5 max-w-[220px]" />
            <span className="font-mono text-xs tabular-nums text-muted">
              {record.progress ?? 0}/{total}
            </span>
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-3">
        {!selectable ? (
          <>
            <div className="hidden sm:block">
              <Rating value={record.rating} size={12} />
            </div>
            <StatusSelect entryId={record.id} type={item.type} status={record.status} compact />
            {isVideo ? (
              <EpisodePlusButton
                entryId={record.id}
                type={item.type}
                progress={record.progress}
                progressTotal={record.progressTotal}
                fallbackTotal={videoDetail?.episodesCount}
                className="hidden md:inline-flex"
              />
            ) : null}
            <FavoriteButton entryId={record.id} favorite={record.favorite} className="hidden size-7 sm:grid" />
          </>
        ) : null}
      </div>
    </div>
      {deleteDialog}
    </>
  );
}
