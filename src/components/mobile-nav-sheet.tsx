"use client";

import Link from "next/link";
import { LogOut, Settings } from "lucide-react";
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export interface NavLinkItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export function MobileNavSheet({
  open,
  onOpenChange,
  isActive,
  dailyLinks,
  growthLinks,
  lifeLinks,
  insightLinks,
  onNavigate,
  onLogout,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isActive: (href: string) => boolean;
  dailyLinks: readonly NavLinkItem[];
  growthLinks: readonly NavLinkItem[];
  lifeLinks: readonly NavLinkItem[];
  insightLinks: readonly NavLinkItem[];
  onNavigate?: (href: string) => void;
  onLogout: () => void;
}) {
  function navigate(href: string) {
    onNavigate?.(href);
    onOpenChange(false);
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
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
                prefetch={false}
                onClick={() => navigate(item.href)}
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

          {growthLinks.length ? (
            <div className="space-y-1">
              <p className="px-2 text-[11px] font-medium uppercase tracking-[0.14em] text-muted">成长</p>
              {growthLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  onClick={() => navigate(item.href)}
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
          ) : null}

          {lifeLinks.length ? (
            <div className="space-y-1">
              <p className="px-2 text-[11px] font-medium uppercase tracking-[0.14em] text-muted">生活管理</p>
              {lifeLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  onClick={() => navigate(item.href)}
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
          ) : null}

          {insightLinks.length ? (
            <div className="space-y-1">
              <p className="px-2 text-[11px] font-medium uppercase tracking-[0.14em] text-muted">回望与统计</p>
              {insightLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  onClick={() => navigate(item.href)}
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
          ) : null}

          <div className="space-y-1 border-t border-line pt-4">
            <Link
              href="/settings"
              prefetch={false}
              onClick={() => navigate("/settings")}
              className="flex min-h-[44px] items-center gap-3 rounded-lg px-2.5 text-sm text-ink-soft hover:bg-surface-2/60"
            >
              <Settings className="size-4" />
              设置
            </Link>
            <button
              type="button"
              onClick={onLogout}
              className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-2.5 text-left text-sm text-[var(--primitive-destructive)] hover:bg-surface-2/60"
            >
              <LogOut className="size-4" />
              退出登录
            </button>
          </div>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
