"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  CalendarDays,
  ChartNoAxesColumn,
  Clapperboard,
  Compass,
  Download,
  Gamepad2,
  Layers,
  Search,
  Sparkles,
} from "lucide-react";
import { SECTIONS, type SectionKey } from "@/lib/media";
import { cn } from "@/lib/utils";

const SECTION_ICONS: Record<SectionKey, React.ComponentType<{ className?: string; style?: React.CSSProperties }>> = {
  games: Gamepad2,
  movies: Clapperboard,
  anime: Sparkles,
  books: BookOpen,
};

const ARCHIVE_SECONDARY = [
  { href: "/archive/timeline", label: "时间线", icon: CalendarDays },
  { href: "/archive/stats", label: "统计", icon: ChartNoAxesColumn },
  { href: "/archive/collections", label: "片单", icon: Layers },
  { href: "/archive/search", label: "搜索添加", icon: Search },
  { href: "/archive/import", label: "导入中心", icon: Download },
] as const;

export function ArchiveSubnav({
  counts,
}: {
  counts: Record<SectionKey, Record<string, number>>;
}) {
  const pathname = usePathname();

  const isActive = (href: string) =>
    href === "/archive"
      ? pathname === "/archive"
      : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav
      aria-label="兴趣档案子导航"
      className="no-print mb-7 flex items-center gap-1.5 overflow-x-auto border-b border-line pb-3"
    >
      <Link
        href="/archive"
        className={cn(
          "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm transition-colors",
          isActive("/archive")
            ? "bg-surface-2 font-medium text-ink"
            : "text-muted hover:bg-surface-2/60 hover:text-ink",
        )}
      >
        <Compass className={cn("size-3.5", isActive("/archive") && "text-[var(--accent)]")} />
        <span>档案总览</span>
      </Link>

      {(Object.keys(SECTIONS) as SectionKey[]).map((key) => {
        const section = SECTIONS[key];
        const Icon = SECTION_ICONS[key];
        const active = isActive(section.href);
        const total = Object.values(counts[key] ?? {}).reduce((sum, n) => sum + n, 0);
        return (
          <Link
            key={key}
            href={section.href}
            data-section={key}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm transition-colors",
              active
                ? "bg-[color-mix(in_srgb,var(--section)_12%,transparent)] font-medium text-ink"
                : "text-muted hover:bg-surface-2/60 hover:text-ink",
            )}
          >
            <Icon className="size-3.5" style={active ? { color: "var(--section)" } : undefined} />
            <span>{section.label}</span>
            {total > 0 ? (
              <span className="font-mono text-[11px] tabular-nums text-muted/80">{total}</span>
            ) : null}
          </Link>
        );
      })}

      <span className="mx-1 h-4 w-px shrink-0 bg-line" aria-hidden="true" />

      {ARCHIVE_SECONDARY.map((item) => {
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm transition-colors",
              active
                ? "bg-surface-2 font-medium text-ink"
                : "text-muted hover:bg-surface-2/60 hover:text-ink",
            )}
          >
            <item.icon className={cn("size-3.5", active && "text-[var(--accent)]")} />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
