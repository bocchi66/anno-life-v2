import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/features/auth/login-form";
import { passwordIsDefaultAsync } from "@/lib/password";
import { getWorkbenchPreferences } from "@/lib/settings";
import { DEFAULT_WORKBENCH_PREFERENCES } from "@/lib/workbench-prefs";

export const metadata: Metadata = { title: "登录" };
export const dynamic = "force-dynamic";

const STRIPES = [
  { label: "TASKS", color: "#007aff", href: "/tasks" },
  { label: "MEMOS", color: "#ff9500", href: "/memos" },
  { label: "ARCHIVE", color: "#ff2d55", href: "/archive" },
  { label: "STATS", color: "#34c759", href: "/archive/stats" },
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const [isDefault, prefs] = await Promise.all([
    passwordIsDefaultAsync(),
    getWorkbenchPreferences().catch(() => DEFAULT_WORKBENCH_PREFERENCES),
  ]);

  return (
    <main className="relative flex min-h-screen flex-col overflow-hidden bg-bg lg:flex-row">
      <div className="pointer-events-none absolute inset-0 opacity-[0.06] [background:radial-gradient(circle_at_20%_10%,var(--fg),transparent_45%)]" />

      <section className="relative z-10 flex flex-1 flex-col justify-between px-8 py-10 sm:px-14 lg:px-20 lg:py-16">
        <div aria-hidden="true" />

        <div className="max-w-xl py-16 lg:py-0">
          <h1>
            <span className="sr-only">Anon Life</span>
            <span className="logo-mark h-24 w-[17.1rem] sm:h-32 sm:w-[22.8rem]" aria-hidden="true" />
          </h1>
          <p className="mt-8 max-w-md text-[15px] leading-relaxed text-muted">
            日历待办、Memos 笔记与游戏影视书漫档案，收进同一个自托管个人工作台。
          </p>

          <div className="mt-10 max-w-sm">
            <LoginForm next={next} defaultHome={prefs.defaultHome} hint={isDefault ? "anonlife" : null} />
          </div>

          <div className="mt-10 flex flex-wrap gap-x-6 gap-y-2 font-mono text-[11px] uppercase tracking-[0.18em] text-muted/75">
            <span>self-hosted</span>
            <span>single user</span>
            <span>no tracking</span>
            <span>json / csv export</span>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-muted/70">
          <span>Anon Life · 私人档案</span>
          <span className="font-mono">EST. 2026</span>
        </div>
      </section>

      <section className="relative hidden flex-1 border-l border-line lg:block">
        <div className="absolute inset-0 grid grid-cols-4">
          {STRIPES.map((stripe) => (
            <Link
              key={stripe.label}
              href={`/login?next=${stripe.href}`}
              className="group relative flex items-center justify-center border-r border-line/60 transition-colors last:border-r-0 hover:bg-surface/40"
            >
              <span
                className="absolute inset-x-0 top-0 h-1 opacity-40 transition-opacity group-hover:opacity-90"
                style={{ backgroundColor: stripe.color }}
              />
              <span
                className="[writing-mode:vertical-rl] font-mono text-[11px] uppercase tracking-[0.5em] transition-colors"
                style={{ color: `color-mix(in srgb, ${stripe.color} 50%, var(--fg))` }}
              >
                {stripe.label}
              </span>
            </Link>
          ))}
        </div>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-bg via-transparent to-transparent" />
        <div className="absolute bottom-10 right-10 text-right">
          <p className="display text-3xl text-ink/80">四类内容</p>
          <p className="mt-1 text-xs text-muted">一套数据模型 · 一条时间线</p>
        </div>
      </section>
    </main>
  );
}
