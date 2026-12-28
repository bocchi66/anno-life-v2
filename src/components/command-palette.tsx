"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CalendarCheck2,
  CalendarDays,
  CalendarRange,
  ChartNoAxesColumn,
  Clapperboard,
  Coins,
  Compass,
  Download,
  FileText,
  Flame,
  FolderKanban,
  Gamepad2,
  HeartPulse,
  Layers,
  LayoutDashboard,
  Moon,
  NotebookPen,
  Package,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  StickyNote,
  Sun,
  Target,
  Wallet,
} from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useTheme } from "@/components/providers";
import { entryDetailHref, TYPE_META } from "@/lib/media";
import type { MediaType } from "@/db/schema";
import type { WorkbenchModuleId } from "@/lib/workbench-prefs";
import { cn } from "@/lib/utils";

interface SearchResponse {
  items: Array<{ id: string; title: string; originalTitle: string | null; type: MediaType; year: number | null }>;
  tasks: Array<{ id: string; title: string; status: string; priority: string; dueDate: string | null }>;
  memos: Array<{ id: string; content: string; tags: string[]; createdAt: string }>;
  documents: Array<{ id: string; title: string; category: string; updatedAt: string }>;
  goals?: Array<{ id: string; title: string; status: string; progress: number }>;
  projects?: Array<{ id: string; title: string; status: string }>;
  habits?: Array<{ id: string; title: string; frequencyType: string }>;
  reviews?: Array<{ id: string; title: string; periodType: string; periodKey: string }>;
  assets?: Array<{ id: string; name: string; category: string; status: string }>;
  rewards?: Array<{ id: string; title: string; costCoins: number }>;
}

interface PaletteEntry {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  moduleId?: WorkbenchModuleId;
  action: () => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  hiddenModules = [],
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hiddenModules?: WorkbenchModuleId[];
}) {
  const router = useRouter();
  const { theme, toggle } = useTheme();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setActiveIndex(0);
      return;
    }
    const timer = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/workbench/search?q=${encodeURIComponent(query.trim())}`, {
          signal: controller.signal,
        });
        const payload = await res.json();
        if (res.ok && payload?.data) {
          setResults(payload.data as SearchResponse);
        }
      } catch {
        // ignore abort/network error
      } finally {
        setLoading(false);
      }
    }, query.trim() ? 140 : 0);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const navigate = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  const hiddenKey = hiddenModules.join(",");

  const staticEntries = useMemo<PaletteEntry[]>(() => {
    const hiddenSet = new Set<string>(hiddenModules);
    const all: PaletteEntry[] = [
      { id: "nav-home", group: "导航", label: "今日总览", hint: "/", icon: LayoutDashboard, action: () => navigate("/") },
      { id: "nav-tasks", group: "导航", label: "日历待办规划", hint: "/tasks", icon: CalendarCheck2, moduleId: "tasks", action: () => navigate("/tasks") },
      { id: "nav-memos", group: "导航", label: "Memos 闪念流", hint: "/memos", icon: StickyNote, moduleId: "memos", action: () => navigate("/memos") },
      { id: "nav-docs", group: "导航", label: "长文档与知识库", hint: "/memos/docs", icon: FileText, moduleId: "docs", action: () => navigate("/memos/docs") },
      { id: "nav-goals", group: "成长", label: "目标 OKR", hint: "/goals", icon: Target, moduleId: "goals", action: () => navigate("/goals") },
      { id: "nav-projects", group: "成长", label: "我的项目", hint: "/projects", icon: FolderKanban, moduleId: "projects", action: () => navigate("/projects") },
      { id: "nav-habits", group: "成长", label: "习惯打卡", hint: "/habits", icon: Flame, moduleId: "habits", action: () => navigate("/habits") },
      { id: "nav-finance", group: "生活管理", label: "财务账户", hint: "/finance", icon: Wallet, moduleId: "finance", action: () => navigate("/finance") },
      { id: "nav-assets", group: "生活管理", label: "物品账户", hint: "/assets", icon: Package, moduleId: "assets", action: () => navigate("/assets") },
      { id: "nav-health", group: "生活管理", label: "健康账户", hint: "/health", icon: HeartPulse, moduleId: "health", action: () => navigate("/health") },
      { id: "nav-focus", group: "生活管理", label: "专注与金币商店", hint: "/focus", icon: Coins, moduleId: "focus", action: () => navigate("/focus") },
      { id: "nav-calendar", group: "回望与统计", label: "人生日历", hint: "/calendar", icon: CalendarRange, moduleId: "calendar", action: () => navigate("/calendar") },
      { id: "nav-timeline", group: "回望与统计", label: "时间线", hint: "/timeline", icon: CalendarDays, moduleId: "timeline", action: () => navigate("/timeline") },
      { id: "nav-workbench-stats", group: "回望与统计", label: "数据统计", hint: "/stats", icon: ChartNoAxesColumn, moduleId: "stats", action: () => navigate("/stats") },
      { id: "nav-life-review", group: "回望与统计", label: "年度人生报告", hint: `/stats/${new Date().getFullYear()}`, icon: Sparkles, moduleId: "stats", action: () => navigate(`/stats/${new Date().getFullYear()}`) },
      { id: "nav-reviews", group: "回望与统计", label: "周期复盘力", hint: "/reviews", icon: RotateCcw, moduleId: "reviews", action: () => navigate("/reviews") },
      { id: "nav-archive", group: "兴趣档案", label: "兴趣档案总览", hint: "/archive", icon: Compass, moduleId: "archive", action: () => navigate("/archive") },
      { id: "nav-games", group: "兴趣档案", label: "游戏库", hint: "/archive/games", icon: Gamepad2, moduleId: "archive", action: () => navigate("/archive/games") },
      { id: "nav-movies", group: "兴趣档案", label: "影视库", hint: "/archive/movies", icon: Clapperboard, moduleId: "archive", action: () => navigate("/archive/movies") },
      { id: "nav-anime", group: "兴趣档案", label: "动漫库", hint: "/archive/anime", icon: Sparkles, moduleId: "archive", action: () => navigate("/archive/anime") },
      { id: "nav-books", group: "兴趣档案", label: "书籍库", hint: "/archive/books", icon: BookOpen, moduleId: "archive", action: () => navigate("/archive/books") },
      { id: "nav-stats", group: "兴趣档案", label: "统计与年度报告", hint: "/archive/stats", icon: ChartNoAxesColumn, moduleId: "archive", action: () => navigate("/archive/stats") },
      { id: "nav-collections", group: "兴趣档案", label: "片单", hint: "/archive/collections", icon: Layers, moduleId: "archive", action: () => navigate("/archive/collections") },
      { id: "nav-search", group: "兴趣档案", label: "搜索 / 添加作品", hint: "/archive/search", icon: Search, moduleId: "archive", action: () => navigate("/archive/search") },
      { id: "nav-import", group: "兴趣档案", label: "导入中心", hint: "/archive/import", icon: Download, moduleId: "archive", action: () => navigate("/archive/import") },
      { id: "nav-settings", group: "系统", label: "工作台设置", hint: "/settings", icon: Settings, action: () => navigate("/settings") },
      {
        id: "action-theme",
        group: "快捷操作",
        label: theme === "dark" ? "切换到浅色模式" : "切换到深色模式",
        hint: "Theme",
        icon: theme === "dark" ? Sun : Moon,
        action: () => {
          toggle();
          onOpenChange(false);
        },
      },
    ];
    return all.filter((entry) => !entry.moduleId || !hiddenSet.has(entry.moduleId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, hiddenKey]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const matchedStatic = q
      ? staticEntries.filter(
          (entry) =>
            entry.label.toLowerCase().includes(q) ||
            entry.group.toLowerCase().includes(q) ||
            (entry.hint?.toLowerCase().includes(q) ?? false),
        )
      : staticEntries.slice(0, 8);

    const dynamicEntries: PaletteEntry[] = [];
    if (results) {
      for (const task of results.tasks) {
        dynamicEntries.push({
          id: `task-${task.id}`,
          group: "待办任务",
          label: task.title,
          hint: task.dueDate ?? task.priority.toUpperCase(),
          icon: CalendarCheck2,
          action: () => navigate("/tasks"),
        });
      }
      for (const memo of results.memos) {
        const preview = memo.content.replace(/\s+/g, " ").trim().slice(0, 48);
        dynamicEntries.push({
          id: `memo-${memo.id}`,
          group: "Memos",
          label: preview || "无标题 Memo",
          hint: memo.tags[0] ? `#${memo.tags[0]}` : undefined,
          icon: NotebookPen,
          action: () => navigate("/memos"),
        });
      }
      for (const doc of results.documents) {
        dynamicEntries.push({
          id: `doc-${doc.id}`,
          group: "长文档",
          label: doc.title,
          hint: doc.category,
          icon: FileText,
          action: () => navigate(`/memos/docs/${doc.id}`),
        });
      }
      for (const goal of results.goals ?? []) {
        dynamicEntries.push({
          id: `goal-${goal.id}`,
          group: "目标 OKR",
          label: goal.title,
          hint: `${goal.progress}%`,
          icon: Target,
          action: () => navigate("/goals"),
        });
      }
      for (const project of results.projects ?? []) {
        dynamicEntries.push({
          id: `project-${project.id}`,
          group: "我的项目",
          label: project.title,
          hint: project.status,
          icon: FolderKanban,
          action: () => navigate(`/projects/${project.id}`),
        });
      }
      for (const habit of results.habits ?? []) {
        dynamicEntries.push({
          id: `habit-${habit.id}`,
          group: "习惯打卡",
          label: habit.title,
          hint:
            habit.frequencyType === "monthly"
              ? "每月"
              : habit.frequencyType === "weekly"
                ? "每周"
                : "每日",
          icon: Flame,
          action: () => navigate("/habits"),
        });
      }
      for (const review of results.reviews ?? []) {
        dynamicEntries.push({
          id: `review-${review.id}`,
          group: "周期复盘",
          label: review.title,
          hint: review.periodKey,
          icon: RotateCcw,
          action: () => navigate(`/reviews/${review.id}`),
        });
      }
      for (const asset of results.assets ?? []) {
        dynamicEntries.push({
          id: `asset-${asset.id}`,
          group: "物品账户",
          label: asset.name,
          hint: asset.category,
          icon: Package,
          action: () => navigate("/assets"),
        });
      }
      for (const reward of results.rewards ?? []) {
        dynamicEntries.push({
          id: `reward-${reward.id}`,
          group: "金币商店",
          label: reward.title,
          hint: `${reward.costCoins} 金币`,
          icon: Coins,
          action: () => navigate("/focus"),
        });
      }
      for (const item of results.items) {
        const meta = TYPE_META[item.type];
        dynamicEntries.push({
          id: `item-${item.id}`,
          group: "兴趣档案",
          label: item.title,
          hint: [meta?.label, item.year].filter(Boolean).join(" · "),
          icon:
            meta?.section === "games"
              ? Gamepad2
              : meta?.section === "books"
                ? BookOpen
                : meta?.section === "anime"
                  ? Sparkles
                  : Clapperboard,
          action: () => navigate(entryDetailHref(meta?.section ?? "games", item.id)),
        });
      }
    }

    return [...dynamicEntries, ...matchedStatic];
  }, [query, results, staticEntries]);

  useEffect(() => {
    setActiveIndex(0);
  }, [entries.length]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (entries.length ? (prev + 1) % entries.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (entries.length ? (prev - 1 + entries.length) % entries.length : 0));
    } else if (event.key === "Enter" && entries[activeIndex]) {
      event.preventDefault();
      entries[activeIndex].action();
    }
  };

  const grouped = useMemo(() => {
    const map = new Map<string, Array<PaletteEntry & { idx: number }>>();
    entries.forEach((entry, idx) => {
      const list = map.get(entry.group) ?? [];
      list.push({ ...entry, idx });
      map.set(entry.group, list);
    });
    return [...map.entries()];
  }, [entries]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showClose={false}
        accessibilityTitle="全局搜索与命令面板"
        className="max-w-xl gap-0 overflow-hidden p-0"
      >
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Search className="size-4 shrink-0 text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="搜索待办、Memo、长文档、物品、奖励、作品，或直接跳转页面…"
            className="w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-muted/70"
            aria-label="全局命令与搜索"
          />
          {loading ? (
            <span className="font-mono text-xs text-muted">检索中</span>
          ) : (
            <kbd className="rounded border border-line px-1.5 py-0.5 font-mono text-[11px] text-muted">
              ESC
            </kbd>
          )}
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-2">
          {entries.length === 0 ? (
            <p className="px-3 py-10 text-center text-sm text-muted">没有匹配的内容或页面</p>
          ) : (
            grouped.map(([groupName, groupItems]) => (
              <div key={groupName} className="mb-2 last:mb-0">
                <p className="px-2.5 py-1 text-[11px] font-medium tracking-wide text-muted">
                  {groupName}
                </p>
                <div className="space-y-0.5">
                  {groupItems.map((item) => {
                    const active = item.idx === activeIndex;
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(item.idx)}
                        onClick={item.action}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors",
                          active ? "bg-surface-2 text-ink" : "text-ink-soft hover:bg-surface-2/60",
                        )}
                      >
                        <Icon className={cn("size-4 shrink-0", active ? "text-[var(--accent)]" : "text-muted")} />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {item.hint ? (
                          <span className="shrink-0 font-mono text-xs text-muted">{item.hint}</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-line bg-surface-2/50 px-4 py-2 text-xs text-muted">
          <span>↑↓ 选择 · Enter 打开</span>
          <span className="font-mono">⌘K / /</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
