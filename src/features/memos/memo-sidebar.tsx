"use client";

import { useMemo, useState } from "react";
import {
  Archive,
  ChevronDown,
  ChevronRight,
  Hash,
  Image as ImageIcon,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { buildTagTree, type MemoStatsData, type TagTreeNode } from "./types";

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
          <div className="mb-2 flex items-center justify-between text-xs text-muted">
            <span>近 12 周记录</span>
            {activeDate ? (
              <button
                type="button"
                onClick={() => onSelectDate("")}
                className="text-[var(--accent)] hover:underline"
              >
                清除日期
              </button>
            ) : null}
          </div>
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
  const hasChildren = node.children.length > 0;
  const active = activeTag === node.fullPath;
  const canManage = Boolean(onRenameTag || onDeleteTag);

  return (
    <div>
      <div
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
