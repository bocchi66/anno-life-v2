"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  CalendarCheck2,
  CalendarDays,
  ChartNoAxesColumn,
  ChevronDown,
  ChevronRight,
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
  LogOut,
  Menu,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  StickyNote,
  Sun,
  Target,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useTheme } from "@/components/providers";
import { SECTIONS, type SectionKey } from "@/lib/media";
import { Tooltip } from "@/components/ui/tooltip";
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CommandPalette } from "@/components/command-palette";

const ICONS = {
  games: Gamepad2,
  movies: Clapperboard,
  anime: Sparkles,
  books: BookOpen,
} as const;

const ARCHIVE_SECONDARY = [
  { href: "/archive/timeline", label: "时间线", icon: CalendarDays },
  { href: "/archive/stats", label: "统计", icon: ChartNoAxesColumn },
  { href: "/archive/collections", label: "片单", icon: Layers },
  { href: "/archive/search", label: "搜索添加", icon: Search },
  { href: "/archive/import", label: "导入中心", icon: Download },
];

export interface WorkbenchCounts {
  openTasks: number;
  memos: number;
}

export function AppShell({
  counts,
  workbenchCounts = { openTasks: 0, memos: 0 },
  children,
}: {
  counts: Record<SectionKey, Record<string, number>>;
  workbenchCounts?: WorkbenchCounts;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggle } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(() => pathname.startsWith("/archive"));
  const [cmdOpen, setCmdOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem("anon-sidebar-collapsed") === "1") setCollapsed(true);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (pathname.startsWith("/archive")) setArchiveOpen(true);
  }, [pathname]);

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

  const isActive = (href: string) =>
    href === "/" || href === "/archive"
      ? pathname === href
      : pathname === href || pathname.startsWith(`${href}/`);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  const dailyLinks = [
    { href: "/", label: "今日总览", icon: LayoutDashboard, badge: 0 },
    { href: "/tasks", label: "日历待办", icon: CalendarCheck2, badge: workbenchCounts.openTasks },
    { href: "/memos", label: "Memos 笔记", icon: StickyNote, badge: workbenchCounts.memos },
    { href: "/memos/docs", label: "长文档", icon: FileText, badge: 0 },
  ];

  const growthLinks = [
    { href: "/goals", label: "目标 OKR", icon: Target, badge: 0 },
    { href: "/projects", label: "我的项目", icon: FolderKanban, badge: 0 },
    { href: "/habits", label: "习惯打卡", icon: Flame, badge: 0 },
    { href: "/reviews", label: "周期复盘", icon: RotateCcw, badge: 0 },
  ];

  const lifeLinks = [
    { href: "/finance", label: "财务账户", icon: Wallet, badge: 0 },
    { href: "/assets", label: "物品账户", icon: Package, badge: 0 },
    { href: "/health", label: "健康账户", icon: HeartPulse, badge: 0 },
    { href: "/focus", label: "专注与金币", icon: Coins, badge: 0 },
  ];

  const renderLink = (item: { href: string; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }) => {
    const active = isActive(item.href);
    const link = (
      <Link
        key={item.href}
        href={item.href}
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

    return collapsed ? (
      <Tooltip key={item.href} content={item.label} side="right">
        {link}
      </Tooltip>
    ) : (
      link
    );
  };

  return (
    <>
      <aside
        className={cn(
          "material-bar fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-line transition-[width] duration-200 lg:flex",
          collapsed ? "w-[72px]" : "w-[244px]",
        )}
      >
        <div
          className={cn(
            "flex items-center px-4 pt-5",
            collapsed ? "flex-col gap-3" : "justify-between",
          )}
        >
          <Link href="/" aria-label="Anon Life" className="group flex items-center overflow-hidden">
            {collapsed ? (
              <span className="grid size-9 place-items-center rounded-xl border border-line bg-surface text-xs font-semibold tracking-tight text-ink">
                AL
              </span>
            ) : (
              <span className="logo-mark logo-mark-sm" role="img" aria-label="Anon Life" />
            )}
          </Link>
          <Tooltip content={collapsed ? "展开侧边栏" : "收起侧边栏"} side="right">
            <button
              type="button"
              onClick={toggleCollapsed}
              className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
              aria-label={collapsed ? "展开侧边栏" : "收起侧边栏"}
            >
              {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
            </button>
          </Tooltip>
        </div>

        <div className={cn("pt-4", collapsed ? "px-3" : "px-3.5")}>
          <Tooltip content="搜索或快捷跳转 (⌘K)" side="right">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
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
          </Tooltip>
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

          <div>
            {!collapsed ? (
              <button
                type="button"
                onClick={() => setArchiveOpen((prev) => !prev)}
                className="flex w-full items-center justify-between px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-muted/75 transition-colors hover:text-ink"
              >
                <span>生活 · 兴趣档案</span>
                {archiveOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
              </button>
            ) : (
              <div className="mb-2 border-t border-line" />
            )}

            {collapsed ? (
              <div className="space-y-0.5">
                {renderLink({ href: "/archive", label: "兴趣档案", icon: Compass })}
                {(Object.keys(SECTIONS) as SectionKey[]).map((key) => {
                  const section = SECTIONS[key];
                  const Icon = ICONS[key];
                  const active = isActive(section.href);
                  return (
                    <Tooltip key={key} content={section.label} side="right">
                      <Link
                        href={section.href}
                        data-section={key}
                        className={cn(
                          "flex h-9 items-center justify-center rounded-lg transition-colors",
                          active
                            ? "bg-[color-mix(in_srgb,var(--section)_12%,transparent)] text-ink"
                            : "text-muted hover:bg-surface-2/60 hover:text-ink",
                        )}
                      >
                        <Icon className="size-4" style={active ? { color: "var(--section)" } : undefined} />
                      </Link>
                    </Tooltip>
                  );
                })}
              </div>
            ) : archiveOpen ? (
              <div className="space-y-0.5">
                {renderLink({ href: "/archive", label: "档案总览", icon: Compass })}
                {(Object.keys(SECTIONS) as SectionKey[]).map((key) => {
                  const section = SECTIONS[key];
                  const Icon = ICONS[key];
                  const total = Object.values(counts[key] ?? {}).reduce((sum, n) => sum + n, 0);
                  const active = isActive(section.href);
                  return (
                    <Link
                      key={key}
                      href={section.href}
                      data-section={key}
                      className={cn(
                        "group flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors",
                        active
                          ? "bg-[color-mix(in_srgb,var(--section)_12%,transparent)] font-medium text-ink"
                          : "text-muted hover:bg-surface-2/60 hover:text-ink",
                      )}
                    >
                      <Icon className="size-4 shrink-0" style={active ? { color: "var(--section)" } : undefined} />
                      <span className="flex-1 truncate">{section.label}</span>
                      <span className="font-mono text-xs tabular-nums text-muted/75">{total || ""}</span>
                    </Link>
                  );
                })}
                <div className="my-1.5 border-t border-line/60" />
                {ARCHIVE_SECONDARY.map((item) => renderLink(item))}
              </div>
            ) : null}
          </div>
        </nav>

        <div className="space-y-0.5 border-t border-line px-3 py-3">
          {renderLink({ href: "/settings", label: "设置", icon: Settings })}
          <div className={cn("flex items-center gap-1 pt-1", collapsed && "flex-col")}>
            <Tooltip content={theme === "dark" ? "切换到浅色" : "切换到深色"} side="right">
              <button
                type="button"
                onClick={toggle}
                className={cn(
                  "flex h-9 items-center gap-2.5 rounded-lg text-sm text-muted transition-colors hover:bg-surface-2/60 hover:text-ink",
                  collapsed ? "w-full justify-center px-0" : "flex-1 px-2.5",
                )}
                aria-label={theme === "dark" ? "切换到浅色" : "切换到深色"}
              >
                {theme === "dark" ? <Sun className="size-4 shrink-0" /> : <Moon className="size-4 shrink-0" />}
                {!collapsed ? <span>{theme === "dark" ? "浅色" : "深色"}</span> : null}
              </button>
            </Tooltip>
            <Tooltip content="退出登录" side="right">
              <button
                type="button"
                onClick={logout}
                className="grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2/60 hover:text-ink"
                aria-label="退出登录"
              >
                <LogOut className="size-4" />
              </button>
            </Tooltip>
          </div>
        </div>
      </aside>

      <header className="material-bar sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line px-4 lg:hidden">
        <Link href="/" aria-label="Anon Life" className="flex items-center">
          <span className="logo-mark logo-mark-sm" aria-hidden="true" />
        </Link>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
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
            onClick={() => setDrawerOpen(true)}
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
            pathname.startsWith("/tasks") ? "max-w-[1760px] lg:px-8" : "max-w-[1560px] lg:px-12",
          )}
        >
          {children}
        </div>
      </main>

      <nav className="material-bar fixed inset-x-0 bottom-0 z-40 grid h-16 grid-cols-5 border-t border-line pb-[env(safe-area-inset-bottom)] lg:hidden">
        {[
          { href: "/", label: "总览", icon: LayoutDashboard },
          { href: "/tasks", label: "待办", icon: CalendarCheck2 },
          { href: "/memos", label: "Memos", icon: StickyNote },
          { href: "/archive", label: "兴趣", icon: Compass },
        ].map((item) => (
          <Link
            key={item.href}
            href={item.href}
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
          onClick={() => setDrawerOpen(true)}
          className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] text-muted transition-colors hover:text-ink"
        >
          <Menu className="size-5" />
          更多
        </button>
      </nav>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>工作台导航</SheetTitle>
          </SheetHeader>
          <SheetBody className="space-y-6">
            <div className="space-y-1">
              <p className="px-2 text-[11px] font-medium uppercase tracking-[0.14em] text-muted">日常</p>
              {dailyLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setDrawerOpen(false)}
                  className={cn(
                    "flex min-h-[44px] items-center gap-3 rounded-lg px-2.5 text-sm",
                    isActive(item.href) ? "bg-surface-2 font-medium text-ink" : "text-ink-soft hover:bg-surface-2/60",
                  )}
                >
                  <item.icon className="size-4" />
                  <span className="flex-1">{item.label}</span>
                  {item.badge ? <span className="font-mono text-xs text-muted">{item.badge}</span> : null}
                </Link>
              ))}
            </div>

            <div className="space-y-1">
              <p className="px-2 text-[11px] font-medium uppercase tracking-[0.14em] text-muted">成长</p>
              {growthLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setDrawerOpen(false)}
                  className={cn(
                    "flex min-h-[44px] items-center gap-3 rounded-lg px-2.5 text-sm",
                    isActive(item.href) ? "bg-surface-2 font-medium text-ink" : "text-ink-soft hover:bg-surface-2/60",
                  )}
                >
                  <item.icon className="size-4" />
                  <span className="flex-1">{item.label}</span>
                </Link>
              ))}
            </div>

            <div className="space-y-1">
              <p className="px-2 text-[11px] font-medium uppercase tracking-[0.14em] text-muted">生活管理</p>
              {lifeLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setDrawerOpen(false)}
                  className={cn(
                    "flex min-h-[44px] items-center gap-3 rounded-lg px-2.5 text-sm",
                    isActive(item.href) ? "bg-surface-2 font-medium text-ink" : "text-ink-soft hover:bg-surface-2/60",
                  )}
                >
                  <item.icon className="size-4" />
                  <span className="flex-1">{item.label}</span>
                </Link>
              ))}
            </div>

            <div className="space-y-1">
              <p className="px-2 text-[11px] font-medium uppercase tracking-[0.14em] text-muted">兴趣档案</p>
              <Link
                href="/archive"
                onClick={() => setDrawerOpen(false)}
                className={cn(
                  "flex min-h-[44px] items-center gap-3 rounded-lg px-2.5 text-sm",
                  isActive("/archive") ? "bg-surface-2 font-medium text-ink" : "text-ink-soft hover:bg-surface-2/60",
                )}
              >
                <Compass className="size-4" />
                档案总览
              </Link>
              {(Object.keys(SECTIONS) as SectionKey[]).map((key) => {
                const section = SECTIONS[key];
                const Icon = ICONS[key];
                return (
                  <Link
                    key={key}
                    href={section.href}
                    onClick={() => setDrawerOpen(false)}
                    className="flex min-h-[44px] items-center gap-3 rounded-lg px-2.5 text-sm text-ink-soft hover:bg-surface-2/60"
                  >
                    <Icon className="size-4" />
                    {section.label}
                  </Link>
                );
              })}
              {ARCHIVE_SECONDARY.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setDrawerOpen(false)}
                  className="flex min-h-[44px] items-center gap-3 rounded-lg px-2.5 text-sm text-ink-soft hover:bg-surface-2/60"
                >
                  <item.icon className="size-4" />
                  {item.label}
                </Link>
              ))}
            </div>

            <div className="space-y-1 border-t border-line pt-4">
              <Link
                href="/settings"
                onClick={() => setDrawerOpen(false)}
                className="flex min-h-[44px] items-center gap-3 rounded-lg px-2.5 text-sm text-ink-soft hover:bg-surface-2/60"
              >
                <Settings className="size-4" />
                设置
              </Link>
              <button
                type="button"
                onClick={logout}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-2.5 text-left text-sm text-[var(--primitive-destructive)] hover:bg-surface-2/60"
              >
                <LogOut className="size-4" />
                退出登录
              </button>
            </div>
          </SheetBody>
        </SheetContent>
      </Sheet>

      <CommandPalette open={cmdOpen} onOpenChange={setCmdOpen} />
    </>
  );
}
