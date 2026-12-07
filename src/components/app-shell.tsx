"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  CalendarDays,
  Clapperboard,
  Gamepad2,
  LayoutDashboard,
  Layers,
  LogOut,
  Moon,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  ChartNoAxesColumn,
  Download,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useTheme } from "@/components/providers";
import { SECTIONS, type SectionKey } from "@/lib/media";
import { Tooltip } from "@/components/ui/tooltip";

const ICONS = {
  games: Gamepad2,
  movies: Clapperboard,
  anime: Sparkles,
  books: BookOpen,
} as const;

const SECONDARY = [
  { href: "/timeline", label: "时间线", icon: CalendarDays },
  { href: "/stats", label: "统计", icon: ChartNoAxesColumn },
  { href: "/collections", label: "片单", icon: Layers },
];

const FOOTER = [
  { href: "/import", label: "导入中心", icon: Download },
  { href: "/settings", label: "设置", icon: Settings },
];

export function AppShell({
  counts,
  children,
}: {
  counts: Record<SectionKey, Record<string, number>>;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggle } = useTheme();

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[236px] flex-col border-r border-line bg-bg-deep/70 backdrop-blur-xl lg:flex">
        <div className="flex items-center justify-center px-5 pt-6">
          <Link href="/" className="group flex items-center">
            <span className="logo-mark" role="img" aria-label="Anon Life" />
          </Link>
        </div>

        <div className="px-4 pt-7">
          <Link
            href="/search"
            className="group flex h-9 items-center gap-2.5 rounded-lg border border-line bg-surface px-3 text-sm text-muted transition-colors hover:border-line-strong hover:text-ink"
          >
            <Search className="size-3.5" />
            <span className="flex-1 text-left">搜索 / 添加</span>
            <kbd className="rounded border border-line px-1.5 py-0.5 font-mono text-[11px] text-muted/75">/</kbd>
          </Link>
        </div>

        <nav className="mt-6 flex-1 space-y-6 overflow-y-auto px-3 pb-6">
          <div>
            <Link
              href="/"
              className={cn(
                "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors",
                isActive("/") ? "bg-surface-2 text-ink" : "text-muted hover:bg-surface-2/60 hover:text-ink",
              )}
            >
              <LayoutDashboard className="size-4" />
              总览
            </Link>
          </div>

          <div>
            <p className="px-2.5 pb-2 text-[11px] uppercase tracking-[0.16em] text-muted/75">Library</p>
            <div className="space-y-0.5">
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
                        ? "bg-[color-mix(in_srgb,var(--section)_10%,transparent)] text-ink"
                        : "text-muted hover:bg-surface-2/60 hover:text-ink",
                    )}
                  >
                    <Icon
                      className="size-4 transition-colors"
                      style={active ? { color: "var(--section)" } : undefined}
                    />
                    <span className="flex-1">{section.label}</span>
                    <span className="font-mono text-xs tabular-nums text-muted/70">{total || ""}</span>
                  </Link>
                );
              })}
            </div>
          </div>

          <div>
            <p className="px-2.5 pb-2 text-[11px] uppercase tracking-[0.16em] text-muted/75">More</p>
            <div className="space-y-0.5">
              {SECONDARY.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors",
                    isActive(item.href)
                      ? "bg-surface-2 text-ink"
                      : "text-muted hover:bg-surface-2/60 hover:text-ink",
                  )}
                >
                  <item.icon className="size-4" />
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        </nav>

        <div className="space-y-0.5 border-t border-line px-3 py-3">
          {FOOTER.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors",
                isActive(item.href) ? "bg-surface-2 text-ink" : "text-muted hover:bg-surface-2/60 hover:text-ink",
              )}
            >
              <item.icon className="size-4" />
              {item.label}
            </Link>
          ))}
          <div className="flex items-center gap-1 pt-1">
            <Tooltip content={theme === "dark" ? "切换到浅色" : "切换到深色"}>
              <button
                onClick={toggle}
                className="flex h-9 flex-1 items-center gap-2.5 rounded-lg px-2.5 text-sm text-muted transition-colors hover:bg-surface-2/60 hover:text-ink"
              >
                {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
                {theme === "dark" ? "浅色" : "深色"}
              </button>
            </Tooltip>
            <Tooltip content="退出登录">
              <button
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

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-bg/85 px-4 backdrop-blur-xl lg:hidden">
        <Link href="/" aria-label="Anon Life" className="flex items-center">
          <span className="logo-mark logo-mark-sm" aria-hidden="true" />
        </Link>
        <div className="flex items-center gap-1">
          <Link href="/search" className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2">
            <Search className="size-4" />
          </Link>
          <button onClick={toggle} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2">
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
          <Link
            href="/settings"
            aria-label="设置"
            title="设置"
            className={cn(
              "grid size-9 place-items-center rounded-lg transition-colors hover:bg-surface-2",
              isActive("/settings") ? "bg-surface-2 text-ink" : "text-muted",
            )}
          >
            <Settings className="size-4" />
          </Link>
        </div>
      </header>

      <main className="min-h-screen pb-20 lg:pb-0 lg:pl-[236px]">
        <div className="mx-auto w-full max-w-[1560px] px-5 pb-16 pt-6 sm:px-8 lg:px-12 lg:pt-10">{children}</div>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 grid h-16 grid-cols-5 border-t border-line bg-bg/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
        {(
          [
            { href: "/", label: "总览", icon: LayoutDashboard },
            ...(Object.keys(SECTIONS) as SectionKey[]).map((key) => ({
              href: SECTIONS[key].href,
              label: SECTIONS[key].label,
              icon: ICONS[key],
            })),
          ] as const
        ).map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex flex-col items-center justify-center gap-1 text-[11px] transition-colors",
              isActive(item.href) ? "text-ink" : "text-muted",
            )}
          >
            <item.icon className="size-5" />
            {item.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
