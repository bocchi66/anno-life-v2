"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Hash,
  Image as ImageIcon,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import { useContextMenu } from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn, todayISO } from "@/lib/utils";
import { buildTagTree, type MemoStatsData, type TagTreeNode } from "./types";

const CALENDAR_WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

function shiftMonthYm(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${y}年${m}月`;
}

function buildMonthGrid(ym: string): Array<{ ymd: string; day: number; inMonth: boolean }> {
  const [y, m] = ym.split("-").map(Number);
  const first = new Date(Date.UTC(y!, m! - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  const totalCells = Math.ceil((offset + daysInMonth) / 7) * 7;

  const cells: Array<{ ymd: string; day: number; inMonth: boolean }> = [];
  for (let i = 0; i < totalCells; i += 1) {
    const dt = new Date(Date.UTC(y!, m! - 1, 1 - offset + i));
    const ymd = dt.toISOString().slice(0, 10);
    cells.push({
      ymd,
      day: dt.getUTCDate(),
      inMonth: ymd.startsWith(ym),
    });
  }
  return cells;
}

export function MemoSidebar({
  stats,
  activeTag,
  activeDate,
  hasAttachments,
  showArchived,
  onSelectTag,
  onSelectDate,
  onToggleAttachments,
  onToggleArchived,
  onRenameTag,
  onDeleteTag,
}: {
  stats: MemoStatsData;
  activeTag: string;
  activeDate: string;
  hasAttachments: boolean;
  showArchived: boolean;
  onSelectTag: (tag: string) => void;
  onSelectDate: (date: string) => void;
  onToggleAttachments: () => void;
  onToggleArchived: () => void;
  onRenameTag?: (tag: string) => void;
  onDeleteTag?: (tag: string) => void;
}) {
  const tagTree = useMemo(() => buildTagTree(stats.tagCounts), [stats.tagCounts]);
  const maxDay = useMemo(() => Math.max(1, ...stats.heatmap.map((d) => d.count)), [stats.heatmap]);
  const today = todayISO();
  const currentMonth = today.slice(0, 7);

  const [calMode, setCalMode] = useState<"calendar" | "heatmap">("calendar");
  const [viewMonth, setViewMonth] = useState<string>(() =>
    activeDate ? activeDate.slice(0, 7) : currentMonth,
  );

  useEffect(() => {
    if (activeDate && /^\d{4}-\d{2}-\d{2}$/.test(activeDate)) {
      setViewMonth(activeDate.slice(0, 7));
    }
  }, [activeDate]);

  const dayCountsMap = useMemo(() => {
    if (stats.dayCounts) return stats.dayCounts;
    const map: Record<string, number> = {};
    for (const item of stats.heatmap) {
      if (item.count > 0) map[item.date] = item.count;
    }
    return map;
  }, [stats.dayCounts, stats.heatmap]);

  const monthCells = useMemo(() => buildMonthGrid(viewMonth), [viewMonth]);

  const monthSummary = useMemo(() => {
    let totalCount = 0;
    let activeDays = 0;
    let maxInMonth = 1;
    for (const cell of monthCells) {
      if (!cell.inMonth) continue;
      const c = dayCountsMap[cell.ymd] ?? 0;
      if (c > 0) {
        totalCount += c;
        activeDays += 1;
        if (c > maxInMonth) maxInMonth = c;
      }
    }
    return { totalCount, activeDays, maxInMonth };
  }, [dayCountsMap, monthCells]);

  const weeks = useMemo(() => {
    const result: Array<Array<{ date: string; count: number }>> = [];
    for (let i = 0; i < stats.heatmap.length; i += 7) {
      result.push(stats.heatmap.slice(i, i + 7));
    }
    return result;
  }, [stats.heatmap]);

  return (
    <aside className="space-y-5">
      <div className="surface-card p-4">
        <div className="grid grid-cols-3 divide-x divide-line text-center">
          <div>
            <p className="display text-2xl tabular-nums">{stats.total}</p>
            <p className="mt-0.5 text-xs text-muted">闪念</p>
          </div>
          <div>
            <p className="display text-2xl tabular-nums">{stats.tagCounts.length}</p>
            <p className="mt-0.5 text-xs text-muted">标签</p>
          </div>
          <div>
            <p className="display text-2xl tabular-nums">{stats.streakDays}</p>
            <p className="mt-0.5 text-xs text-muted">连续天</p>
          </div>
        </div>

        <div className="mt-4 border-t border-line pt-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div data-surface="well" className="inline-flex rounded-lg p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setCalMode("calendar")}
                data-surface={calMode === "calendar" ? "control" : undefined}
                className={cn(
                  "rounded-md px-2 py-0.5 transition-colors",
                  calMode === "calendar" ? "font-medium text-ink" : "text-muted hover:text-ink",
                )}
              >
                月历
              </button>
              <button
                type="button"
                onClick={() => setCalMode("heatmap")}
                data-surface={calMode === "heatmap" ? "control" : undefined}
                className={cn(
                  "rounded-md px-2 py-0.5 transition-colors",
                  calMode === "heatmap" ? "font-medium text-ink" : "text-muted hover:text-ink",
                )}
              >
                热力图
              </button>
            </div>
            {activeDate ? (
              <button
                type="button"
                onClick={() => onSelectDate("")}
                className="text-xs text-[var(--accent)] hover:underline"
              >
                清除日期
              </button>
            ) : null}
          </div>

          {calMode === "calendar" ? (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">
                  {formatMonthLabel(viewMonth)}
                </span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMonth((m) => shiftMonthYm(m, -1))}
                    aria-label="上个月"
                    className="grid size-6 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                  >
                    <ChevronLeft className="size-3.5" />
                  </button>
                  {viewMonth !== currentMonth ? (
                    <button
                      type="button"
                      onClick={() => setViewMonth(currentMonth)}
                      className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[var(--section)] hover:bg-surface-2"
                    >
                      今
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setViewMonth((m) => shiftMonthYm(m, 1))}
                    aria-label="下个月"
                    className="grid size-6 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                  >
                    <ChevronRight className="size-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted">
                {CALENDAR_WEEKDAYS.map((wd) => (
                  <span key={wd} className="py-0.5">
                    {wd}
                  </span>
                ))}
              </div>

              <div className="mt-1 grid grid-cols-7 gap-1">
                {monthCells.map((cell) => {
                  const dayCount = dayCountsMap[cell.ymd] ?? 0;
                  const selected = activeDate === cell.ymd;
                  const isToday = cell.ymd === today;
                  const level = dayCount
                    ? Math.min(4, Math.max(1, Math.ceil((dayCount / monthSummary.maxInMonth) * 4)))
                    : 0;

                  return (
                    <button
                      key={cell.ymd}
                      type="button"
                      onClick={() => onSelectDate(selected ? "" : cell.ymd)}
                      title={`${cell.ymd} · ${dayCount} 条`}
                      aria-label={`${cell.ymd} ${dayCount} 条 Memo`}
                      style={
                        !selected && level > 0
                          ? {
                              backgroundColor: `color-mix(in srgb, var(--section) ${14 + level * 11}%, transparent)`,
                            }
                          : undefined
                      }
                      className={cn(
                        "relative flex aspect-square w-full items-center justify-center rounded-md text-xs tabular-nums transition-colors",
                        selected
                          ? "bg-[var(--section)] font-semibold text-white shadow-sm"
                          : cell.inMonth
                            ? dayCount > 0
                              ? "font-medium text-ink hover:opacity-85"
                              : "text-ink-soft hover:bg-surface-2"
                            : "text-muted/40 hover:bg-surface-2/60",
                        isToday && !selected && "ring-1 ring-[var(--section)]",
                      )}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>

              <p className="mt-2.5 text-center font-mono text-[11px] text-muted">
                本月 {monthSummary.totalCount} 条 · {monthSummary.activeDays} 天有记录
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-12 gap-1">
              {weeks.map((week, wIdx) => (
                <div key={wIdx} className="grid grid-rows-7 gap-1">
                  {week.map((day) => {
                    const selected = activeDate === day.date;
                    const level = day.count
                      ? Math.min(4, Math.max(1, Math.ceil((day.count / maxDay) * 4)))
                      : 0;
                    return (
                      <button
                        key={day.date}
                        type="button"
                        onClick={() => onSelectDate(selected ? "" : day.date)}
                        title={`${day.date} · ${day.count} 条`}
                        className={cn(
                          "aspect-square w-full rounded-[3px] transition-transform hover:scale-110",
                          selected && "ring-1 ring-[var(--fg)] ring-offset-1 ring-offset-surface",
                          !level && "bg-surface-3",
                        )}
                        style={
                          level
                            ? {
                                backgroundColor: `color-mix(in srgb, var(--section) ${24 + level * 19}%, var(--surface-3))`,
                              }
                            : undefined
                        }
                        aria-label={`${day.date} ${day.count} 条 Memo`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="surface-card space-y-1 p-2.5">
        <button
          type="button"
          onClick={onToggleAttachments}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
            hasAttachments ? "bg-surface-2 font-medium text-ink" : "text-ink-soft hover:bg-surface-2/60",
          )}
        >
          <ImageIcon className="size-4 text-muted" />
          <span className="flex-1 text-left">仅含图片</span>
        </button>
        <button
          type="button"
          onClick={onToggleArchived}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
            showArchived ? "bg-surface-2 font-medium text-ink" : "text-ink-soft hover:bg-surface-2/60",
          )}
        >
          <Archive className="size-4 text-muted" />
          <span className="flex-1 text-left">已归档</span>
          <span className="font-mono text-xs text-muted">{stats.archived}</span>
        </button>
      </div>

      <div className="surface-card p-3">
        <div className="mb-2 flex items-center justify-between px-1.5">
          <span className="text-xs font-medium text-muted">标签树</span>
          {activeTag ? (
            <button
              type="button"
              onClick={() => onSelectTag("")}
              className="text-xs text-[var(--accent)] hover:underline"
            >
              全部
            </button>
          ) : null}
        </div>
        {tagTree.length === 0 ? (
          <p className="px-1.5 py-3 text-xs text-muted">在内容中输入 #标签 自动生成</p>
        ) : (
          <div className="space-y-0.5">
            {tagTree.map((node) => (
              <TagTreeRow
                key={node.fullPath}
                node={node}
                activeTag={activeTag}
                onSelectTag={onSelectTag}
                onRenameTag={onRenameTag}
                onDeleteTag={onDeleteTag}
              />
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

function TagTreeRow({
  node,
  activeTag,
  onSelectTag,
  onRenameTag,
  onDeleteTag,
  depth = 0,
}: {
  node: TagTreeNode;
  activeTag: string;
  onSelectTag: (tag: string) => void;
  onRenameTag?: (tag: string) => void;
  onDeleteTag?: (tag: string) => void;
  depth?: number;
}) {
  const [expanded, setExpanded] = useState(true);
  const { openContextMenu } = useContextMenu();
  const hasChildren = node.children.length > 0;
  const active = activeTag === node.fullPath;
  const canManage = Boolean(onRenameTag || onDeleteTag);

  return (
    <div>
      <div
        onContextMenu={(e) => {
          openContextMenu(e, {
            title: `#${node.fullPath}`,
            subtitle: `${node.count} 条笔记`,
            items: [
              {
                type: "item",
                label: active ? "取消筛选" : "筛选此标签",
                icon: <Hash />,
                onSelect: () => onSelectTag(active ? "" : node.fullPath),
              },
              ...(onRenameTag
                ? [
                    {
                      type: "item" as const,
                      label: "重命名标签",
                      icon: <Pencil />,
                      onSelect: () => onRenameTag(node.fullPath),
                    },
                  ]
                : []),
              ...(onDeleteTag
                ? [
                    { type: "separator" as const },
                    {
                      type: "item" as const,
                      label: "批量移除标签",
                      icon: <Trash2 />,
                      danger: true,
                      onSelect: () => onDeleteTag(node.fullPath),
                    },
                  ]
                : []),
            ],
          });
        }}
        className={cn(
          "group flex items-center gap-1 rounded-lg px-1.5 py-1.5 text-sm transition-colors",
          active ? "bg-surface-2 font-medium text-[var(--section)]" : "text-ink-soft hover:bg-surface-2/60",
        )}
        style={{ paddingLeft: `${depth * 14 + 6}px` }}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="grid size-4 shrink-0 place-items-center text-muted hover:text-ink"
            aria-label={expanded ? "收起子标签" : "展开子标签"}
          >
            {expanded ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
          </button>
        ) : (
          <Hash className="size-3.5 shrink-0 text-muted/75" />
        )}
        <button
          type="button"
          onClick={() => onSelectTag(active ? "" : node.fullPath)}
          className="min-w-0 flex-1 truncate text-left"
        >
          {node.name}
        </button>
        <span className="font-mono text-xs tabular-nums text-muted group-hover:hidden">
          {node.count}
        </span>
        {canManage ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`管理标签 ${node.fullPath}`}
                className="hidden size-5 place-items-center rounded text-muted hover:bg-surface-3 hover:text-ink group-hover:grid data-[popup-open]:grid"
              >
                <MoreHorizontal className="size-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {onRenameTag ? (
                <DropdownMenuItem onSelect={() => onRenameTag(node.fullPath)}>
                  <Pencil className="size-3.5" />
                  重命名标签
                </DropdownMenuItem>
              ) : null}
              {onRenameTag && onDeleteTag ? <DropdownMenuSeparator /> : null}
              {onDeleteTag ? (
                <DropdownMenuItem destructive onSelect={() => onDeleteTag(node.fullPath)}>
                  <Trash2 className="size-3.5" />
                  批量移除标签
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      {hasChildren && expanded ? (
        <div className="space-y-0.5">
          {node.children.map((child) => (
            <TagTreeRow
              key={child.fullPath}
              node={child}
              activeTag={activeTag}
              onSelectTag={onSelectTag}
              onRenameTag={onRenameTag}
              onDeleteTag={onDeleteTag}
              depth={depth + 1}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
