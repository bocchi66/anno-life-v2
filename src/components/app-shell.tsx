"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarCheck2,
  CalendarDays,
  CalendarRange,
  ChartNoAxesColumn,
  Coins,
  Compass,
  FileText,
  Flame,
  FolderKanban,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Search,
  Settings,
  StickyNote,
  Sun,
  Target,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useTheme } from "@/components/providers";
import type { SectionKey } from "@/lib/media";
import {
  DEFAULT_WORKBENCH_PREFERENCES,
  type WorkbenchModuleId,
  type WorkbenchPreferences,
} from "@/lib/workbench-prefs";

const CommandPalette = dynamic(
  () => import("@/components/command-palette").then((m) => m.CommandPalette),
  { ssr: false },
);

const MobileNavSheet = dynamic(
  () => import("@/components/mobile-nav-sheet").then((m) => m.MobileNavSheet),
  { ssr: false },
);

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export interface WorkbenchCounts {
  openTasks: number;
  memos: number;
}

export function AppShell({
  counts,
  workbenchCounts = { openTasks: 0, memos: 0 },
  prefs = DEFAULT_WORKBENCH_PREFERENCES,
  children,
}: {
  counts: Record<SectionKey, Record<string, number>>;
  workbenchCounts?: WorkbenchCounts;
  prefs?: WorkbenchPreferences;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggle } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [hasOpenedCmd, setHasOpenedCmd] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [hasOpenedDrawer, setHasOpenedDrawer] = useState(false);
  const [liveCounts, setLiveCounts] = useState(workbenchCounts);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const prefetchedAtRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  useEffect(() => {
    if (!pendingHref) return;
    const timer = window.setTimeout(() => setPendingHref(null), 8000);
    return () => window.clearTimeout(timer);
  }, [pendingHref]);

  const prefetchRoute = useCallback(
    (href: string) => {
      const now = Date.now();
      const last = prefetchedAtRef.current.get(href) ?? 0;
      if (now - last < 15_000) return;
      prefetchedAtRef.current.set(href, now);
      router.prefetch(href);
    },
    [router],
  );

  const handleNavClick = useCallback(
    (event: React.MouseEvent<HTMLAnchorElement>, href: string) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      if (href !== pathname) {
        setPendingHref(href);
      }
    },
    [pathname],
  );

  useEffect(() => {
    setLiveCounts(workbenchCounts);
  }, [workbenchCounts.openTasks, workbenchCounts.memos]);

  useEffect(() => {
    function onCountsEvent(event: Event) {
      const detail = (event as CustomEvent<{
        openTasks?: number;
        memos?: number;
        openTasksDelta?: number;
        memosDelta?: number;
      }>).detail;
      if (!detail) return;
      setLiveCounts((prev) => ({
        openTasks:
          detail.openTasks !== undefined
            ? detail.openTasks
            : Math.max(0, prev.openTasks + (detail.openTasksDelta ?? 0)),
        memos:
          detail.memos !== undefined
            ? detail.memos
            : Math.max(0, prev.memos + (detail.memosDelta ?? 0)),
      }));
    }
    window.addEventListener("anon:workbench-counts", onCountsEvent);
    return () => window.removeEventListener("anon:workbench-counts", onCountsEvent);
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setHasOpenedCmd(true);
        setCmdOpen((prev) => !prev);
        return;
      }
      if (!cmdOpen && event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        if (isEditableElement(event.target)) return;
        event.preventDefault();
        setHasOpenedCmd(true);
        setCmdOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cmdOpen]);

  const preloadCommandPalette = () => {
    void import("@/components/command-palette");
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (win.requestIdleCallback) {
      const id = win.requestIdleCallback(preloadCommandPalette, { timeout: 1200 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(preloadCommandPalette, 800);
    return () => window.clearTimeout(timer);
  }, []);

  function openCmdPalette() {
    setHasOpenedCmd(true);
    setCmdOpen(true);
  }

  function openMobileDrawer() {
    setHasOpenedDrawer(true);
    setDrawerOpen(true);
  }

  useEffect(() => {
    try {
      if (localStorage.getItem("anon-sidebar-collapsed") === "1") setCollapsed(true);
    } catch {
      // ignore
    }
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("anon-sidebar-collapsed", next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  }

  const effectivePath = pendingHref ?? pathname;
  const isActive = (href: string) =>
    href === "/"
      ? effectivePath === "/"
      : effectivePath === href || effectivePath.startsWith(`${href}/`);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  const hiddenSet = new Set<WorkbenchModuleId>(prefs.hiddenModules);
  const brandName = prefs.displayName || "Anon Life";
  const archiveTotal = Object.values(counts).reduce(
    (sum, sectionCounts) => sum + Object.values(sectionCounts ?? {}).reduce((a, b) => a + b, 0),
    0,
  );

  const dailyLinks = (
    [
      { href: "/", label: "今日总览", icon: LayoutDashboard, badge: 0, moduleId: null },
      { href: "/tasks", label: "日历待办", icon: CalendarCheck2, badge: liveCounts.openTasks, moduleId: "tasks" as const },
      { href: "/memos", label: "Memos 笔记", icon: StickyNote, badge: liveCounts.memos, moduleId: "memos" as const },
      { href: "/memos/docs", label: "长文档", icon: FileText, badge: 0, moduleId: "docs" as const },
    ] as const
  ).filter((item) => !item.moduleId || !hiddenSet.has(item.moduleId));

  const growthLinks = (
    [
      { href: "/goals", label: "目标 OKR", icon: Target, badge: 0, moduleId: "goals" as const },
      { href: "/projects", label: "我的项目", icon: FolderKanban, badge: 0, moduleId: "projects" as const },
      { href: "/habits", label: "习惯打卡", icon: Flame, badge: 0, moduleId: "habits" as const },
    ] as const
  ).filter((item) => !hiddenSet.has(item.moduleId));

  const lifeLinks = (
    [
      { href: "/finance", label: "财务账户", icon: Wallet, badge: 0, moduleId: "finance" as const },
      { href: "/assets", label: "物品账户", icon: Package, badge: 0, moduleId: "assets" as const },
      { href: "/health", label: "健康账户", icon: HeartPulse, badge: 0, moduleId: "health" as const },
      { href: "/focus", label: "专注与金币", icon: Coins, badge: 0, moduleId: "focus" as const },
      { href: "/archive", label: "兴趣档案", icon: Compass, badge: archiveTotal, moduleId: "archive" as const },
    ] as const
  ).filter((item) => !hiddenSet.has(item.moduleId));

  const insightLinks = (
    [
      { href: "/calendar", label: "人生日历", icon: CalendarRange, badge: 0, moduleId: "calendar" as const },
      { href: "/timeline", label: "时间线", icon: CalendarDays, badge: 0, moduleId: "timeline" as const },
      { href: "/stats", label: "数据统计", icon: ChartNoAxesColumn, badge: 0, moduleId: "stats" as const },
      { href: "/reviews", label: "周期复盘", icon: RotateCcw, badge: 0, moduleId: "reviews" as const },
    ] as const
  ).filter((item) => !hiddenSet.has(item.moduleId));

  const mobileBottomLinks = (
    [
      { href: "/", label: "总览", icon: LayoutDashboard, moduleId: null },
      { href: "/tasks", label: "待办", icon: CalendarCheck2, moduleId: "tasks" as const },
      { href: "/memos", label: "Memos", icon: StickyNote, moduleId: "memos" as const },
      { href: "/archive", label: "兴趣", icon: Compass, moduleId: "archive" as const },
    ] as const
  ).filter((item) => !item.moduleId || !hiddenSet.has(item.moduleId));

  const renderLink = (item: { href: string; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }) => {
    const active = isActive(item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        prefetch={false}
        onMouseEnter={() => prefetchRoute(item.href)}
        onFocus={() => prefetchRoute(item.href)}
        onClick={(e) => handleNavClick(e, item.href)}
        title={collapsed ? item.label : undefined}
        className={cn(
          "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors",
          collapsed && "justify-center px-0",
          active ? "bg-surface-2 font-medium text-ink" : "text-muted hover:bg-surface-2/60 hover:text-ink",
        )}
      >
        <item.icon className={cn("size-4 shrink-0", active && "text-[var(--accent)]")} />
        {!collapsed ? <span className="flex-1 truncate">{item.label}</span> : null}
        {!collapsed && item.badge ? (
          <span className="font-mono text-xs tabular-nums text-muted/80">{item.badge}</span>
        ) : null}
      </Link>
    );
  };

  return (
    <>
      {pendingHref ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-[color-mix(in_srgb,var(--accent)_18%,transparent)]"
        >
          <div className="h-full w-2/3 animate-pulse rounded-r-full bg-[var(--accent)]" />
        </div>
      ) : null}
      <aside
        className={cn(
          "material-bar fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-line transition-[width] duration-200 lg:flex",
          collapsed ? "w-[72px]" : "w-[244px]",
        )}
      >
        <div
          className={cn(
            "px-4 pt-5",
            collapsed ? "flex flex-col items-center gap-3" : "relative flex items-center justify-center",
          )}
        >
          {collapsed ? (
            <>
              <Link href="/" aria-label={brandName} className="group flex items-center overflow-hidden">
                <span className="grid size-9 place-items-center rounded-xl border border-line bg-surface text-xs font-semibold tracking-tight text-ink">
                  AL
                </span>
              </Link>
              <button
                type="button"
                onClick={toggleCollapsed}
                title="展开侧边栏"
                className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                aria-label="展开侧边栏"
              >
                <PanelLeftOpen className="size-4" />
              </button>
            </>
          ) : (
            <div className="relative flex w-full items-center justify-center">
              <Link href="/" aria-label={brandName} className="group flex items-center justify-center overflow-hidden">
                <span className="logo-mark logo-mark-sidebar" role="img" aria-label={brandName} />
              </Link>
              <button
                type="button"
                onClick={toggleCollapsed}
                title="收起侧边栏"
                className="absolute right-0 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                aria-label="收起侧边栏"
              >
                <PanelLeftClose className="size-4" />
              </button>
            </div>
          )}
        </div>

        <div className={cn("pt-4", collapsed ? "px-3" : "px-3.5")}>
          <button
            type="button"
            onClick={openCmdPalette}
            onMouseEnter={preloadCommandPalette}
            onFocus={preloadCommandPalette}
            title={collapsed ? "搜索或快捷跳转 (⌘K)" : undefined}
            className={cn(
              "flex h-9 w-full items-center gap-2 rounded-lg border border-line bg-surface/80 text-sm text-muted transition-colors hover:border-line-strong hover:text-ink",
              collapsed ? "justify-center px-0" : "px-2.5",
            )}
            aria-label="打开全局搜索命令面板"
          >
            <Search className="size-3.5 shrink-0" />
            {!collapsed ? (
              <>
                <span className="flex-1 truncate text-left">搜索 / 跳转</span>
                <kbd className="rounded border border-line px-1.5 py-0.5 font-mono text-[11px] text-muted/75">
                  ⌘K
                </kbd>
              </>
            ) : null}
          </button>
        </div>

        <nav className="mt-5 flex-1 space-y-5 overflow-y-auto px-3 pb-6">
          <div>
            {!collapsed ? (
              <p className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-muted/75">
                日常
              </p>
            ) : null}
            <div className="space-y-0.5">{dailyLinks.map(renderLink)}</div>
          </div>

          {growthLinks.length ? (
            <div>
              {!collapsed ? (
                <p className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-muted/75">
                  成长
                </p>
              ) : (
                <div className="mb-2 border-t border-line" />
              )}
              <div className="space-y-0.5">{growthLinks.map(renderLink)}</div>
            </div>
          ) : null}

          {lifeLinks.length ? (
            <div>
              {!collapsed ? (
                <p className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-muted/75">
                  生活管理
                </p>
              ) : (
                <div className="mb-2 border-t border-line" />
              )}
              <div className="space-y-0.5">{lifeLinks.map(renderLink)}</div>
            </div>
          ) : null}

          {insightLinks.length ? (
            <div>
              {!collapsed ? (
                <p className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-muted/75">
                  回望与统计
                </p>
              ) : (
                <div className="mb-2 border-t border-line" />
              )}
              <div className="space-y-0.5">{insightLinks.map(renderLink)}</div>
            </div>
          ) : null}
        </nav>

        <div className="space-y-0.5 border-t border-line px-3 py-3">
          {renderLink({ href: "/settings", label: "设置", icon: Settings })}
          <div className={cn("flex items-center gap-1 pt-1", collapsed && "flex-col")}>
            <button
              type="button"
              onClick={toggle}
              title={collapsed ? (theme === "dark" ? "切换到浅色" : "切换到深色") : undefined}
              className={cn(
                "flex h-9 items-center gap-2.5 rounded-lg text-sm text-muted transition-colors hover:bg-surface-2/60 hover:text-ink",
                collapsed ? "w-full justify-center px-0" : "flex-1 px-2.5",
              )}
              aria-label={theme === "dark" ? "切换到浅色" : "切换到深色"}
            >
              {theme === "dark" ? <Sun className="size-4 shrink-0" /> : <Moon className="size-4 shrink-0" />}
              {!collapsed ? <span>{theme === "dark" ? "浅色" : "深色"}</span> : null}
            </button>
            <button
              type="button"
              onClick={logout}
              title="退出登录"
              className="grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2/60 hover:text-ink"
              aria-label="退出登录"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      <header className="material-bar sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line px-4 lg:hidden">
        <Link href="/" aria-label={brandName} className="flex items-center">
          <span className="logo-mark logo-mark-sm" aria-hidden="true" />
        </Link>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={openCmdPalette}
            onMouseEnter={preloadCommandPalette}
            onFocus={preloadCommandPalette}
            className="grid size-11 place-items-center rounded-lg text-muted hover:bg-surface-2"
            aria-label="打开搜索"
          >
            <Search className="size-4" />
          </button>
          <button
            type="button"
            onClick={toggle}
            className="grid size-11 place-items-center rounded-lg text-muted hover:bg-surface-2"
            aria-label="切换主题"
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
          <button
            type="button"
            onClick={openMobileDrawer}
            className="grid size-11 place-items-center rounded-lg text-muted hover:bg-surface-2"
            aria-label="打开菜单"
          >
            <Menu className="size-4" />
          </button>
        </div>
      </header>

      <main
        className={cn(
          "min-h-screen pb-20 transition-[padding] duration-200 lg:pb-0",
          collapsed ? "lg:pl-[72px]" : "lg:pl-[244px]",
        )}
      >
        <div
          className={cn(
            "mx-auto w-full px-4 pb-16 pt-6 sm:px-8 lg:pt-10",
            pathname.startsWith("/tasks") ||
            pathname.startsWith("/calendar") ||
            pathname.startsWith("/memos/docs")
              ? "max-w-[1920px] lg:px-8"
              : "max-w-[1560px] lg:px-12",
          )}
        >
          {children}
        </div>
      </main>

      <nav
        className="material-bar fixed inset-x-0 bottom-0 z-40 grid h-16 border-t border-line pb-[env(safe-area-inset-bottom)] lg:hidden"
        style={{ gridTemplateColumns: `repeat(${mobileBottomLinks.length + 1}, minmax(0, 1fr))` }}
      >
        {mobileBottomLinks.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            onMouseEnter={() => prefetchRoute(item.href)}
            onFocus={() => prefetchRoute(item.href)}
            onClick={(e) => handleNavClick(e, item.href)}
            className={cn(
              "flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] transition-colors",
              isActive(item.href) ? "font-medium text-[var(--accent)]" : "text-muted",
            )}
          >
            <item.icon className="size-5" />
            {item.label}
          </Link>
        ))}
        <button
          type="button"
          onClick={openMobileDrawer}
          className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] text-muted transition-colors hover:text-ink"
        >
          <Menu className="size-5" />
          更多
        </button>
      </nav>

      {hasOpenedDrawer ? (
        <MobileNavSheet
          open={drawerOpen}
          onOpenChange={setDrawerOpen}
          isActive={isActive}
          dailyLinks={dailyLinks}
          growthLinks={growthLinks}
          lifeLinks={lifeLinks}
          insightLinks={insightLinks}
          onNavigate={(href) => {
            if (href !== pathname) setPendingHref(href);
          }}
          onLogout={logout}
        />
      ) : null}

      {hasOpenedCmd ? (
        <CommandPalette open={cmdOpen} onOpenChange={setCmdOpen} hiddenModules={prefs.hiddenModules} />
      ) : null}
    </>
  );
}
