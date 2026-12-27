import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  Clapperboard,
  Gamepad2,
  Plus,
  Sparkles,
  Star,
  Timer,
  TrendingUp,
} from "lucide-react";
import { Cover } from "@/components/media/cover";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { inProgressEntries, sectionCounts } from "@/lib/library";
import {
  monthlyCompletions,
  overviewStats,
  recentActivity,
} from "@/lib/stats";
import { activityStreak } from "@/lib/activity";
import { SECTIONS, SECTION_ACCENT, type SectionKey } from "@/lib/media";
import { formatHours, formatRelative } from "@/lib/utils";
import { entryHref } from "@/features/library/links";

export const metadata: Metadata = { title: "总览" };
export const dynamic = "force-dynamic";

const SECTION_ICONS = {
  games: Gamepad2,
  movies: Clapperboard,
  anime: Sparkles,
  books: BookOpen,
} as const;

const LOG_LABELS: Record<string, string> = {
  watch: "观看",
  episode_watch: "看了一集",
  read_session: "阅读",
  status_change: "状态",
  note: "笔记",
};

function greeting(hour: number) {
  if (hour < 5) return "夜深了";
  if (hour < 11) return "早上好";
  if (hour < 14) return "中午好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

export default async function DashboardPage() {
  const now = new Date();
  const year = now.getFullYear();
  const [overview, months, continuing, activity, streak, counts] = await Promise.all([
    overviewStats(year),
    monthlyCompletions(year),
    inProgressEntries(4),
    recentActivity(8),
    activityStreak(year),
    sectionCounts("games"),
  ]);

  const totalEntries = Object.values(overview.totals).reduce((sum, n) => sum + n, 0);
  const completedThisYear = Object.values(overview.completedThisYear).reduce((sum, n) => sum + n, 0);
  const monthIndex = now.getMonth();
  const monthCompleted = months[monthIndex]?.total ?? 0;
  const maxMonth = Math.max(1, ...months.map((m) => m.total));
  const isEmpty = totalEntries === 0;
  const inProgressTotal = Object.values(continuing).reduce((sum, list) => sum + list.length, 0);

  return (
    <div className="fade-up space-y-12">
      <header className="relative flex flex-col gap-6 border-b border-line pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow text-xs tracking-[0.14em]">
            {now.toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric", weekday: "long" })}
          </p>
          <h1 className="display mt-2 text-4xl leading-[1.08] sm:text-[2.75rem]">
            {greeting(now.getHours())}
            <span className="text-[var(--accent)]">。</span>
          </h1>
          <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-muted">
            {isEmpty
              ? "你的私人档案馆还空着。从一本书、一部电影或一局游戏开始。"
              : `已收录 ${totalEntries} 个作品，${year} 年完成了 ${completedThisYear} 个，连续记录 ${streak.days} 天。`}
          </p>
        </div>
        <div className="flex items-end gap-6">
          <div className="text-right">
            <p className="text-xs text-muted">累计时长</p>
            <p className="display mt-1 text-3xl leading-none tabular-nums sm:text-[2rem]">{formatHours(overview.totalTimeMin)}</p>
          </div>
          <Button asChild variant="accent" size="sm">
            <Link href="/archive/search">
              <Plus className="size-3.5" />
              添加记录
            </Link>
          </Button>
        </div>
      </header>

      {isEmpty ? <Onboarding /> : null}

      {!isEmpty ? (
        <section className="grid grid-cols-2 divide-line rounded-2xl border border-line bg-surface/50 sm:grid-cols-4 sm:divide-x">
        {(
          Object.keys(SECTIONS) as SectionKey[]
        ).map((key) => {
          const Icon = SECTION_ICONS[key];
          const section = SECTIONS[key];
          return (
            <Link
              key={key}
              href={section.href}
              data-section={key}
              className="group relative px-5 py-5 transition-colors hover:bg-surface-2/50 first:rounded-l-2xl last:rounded-r-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-medium text-ink-soft">
                  <Icon className="size-4" style={{ color: SECTION_ACCENT[key] }} />
                  {section.label}
                </span>
                <ArrowUpRight className="size-3.5 text-muted/40 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </div>
              <p className="display mt-3.5 text-3xl leading-none tabular-nums sm:text-[2.125rem]">
                {overview.totals[key]}
              </p>
              <p className="mt-1.5 text-xs text-muted">
                本年完成 {overview.completedThisYear[key]}
              </p>
            </Link>
          );
        })}
        </section>
      ) : null}

      {inProgressTotal > 0 ? (
        <section>
          <SectionHeading
            eyebrow="CONTINUE"
            title="正在继续"
            aside={`${inProgressTotal} 个未完成`}
            href="/archive/timeline"
          />
          <div className="mt-5 grid gap-x-8 gap-y-6 md:grid-cols-2 xl:grid-cols-4">
            {(Object.keys(SECTIONS) as SectionKey[]).map((key) => {
              const list = continuing[key];
              if (!list.length) return null;
              return (
                <div key={key} data-section={key} className="min-w-0">
                  <div className="flex items-center justify-between border-b border-line pb-2">
                    <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                      <span className="size-1.5 rounded-full bg-[var(--section)]" />
                      {SECTIONS[key].label}
                    </span>
                    <Link href={SECTIONS[key].href} className="text-xs text-muted hover:text-ink">
                      全部 →
                    </Link>
                  </div>
                  <ul className="mt-3 space-y-3">
                    {list.map(({ entry, item, videoDetail, bookDetail }) => {
                      const isGame = key === "games";
                      const total =
                        entry.progressTotal ??
                        videoDetail?.episodesCount ??
                        bookDetail?.pageCount ??
                        null;
                      return (
                        <li key={entry.id}>
                          <Link
                            href={entryHref(key, item.id)}
                            className="group flex items-center gap-3 rounded-lg p-1 transition-colors hover:bg-surface-2/60"
                          >
                            <Cover
                              src={item.coverUrl}
                              title={item.title}
                              type={item.type}
                              className="h-14 w-10 shrink-0 rounded-md"
                              sizes="40px"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium leading-snug group-hover:text-[var(--section)]">
                                {item.title}
                              </p>
                              <p className="mt-0.5 font-mono text-xs text-muted">
                                {isGame
                                  ? `累计 ${formatHours(entry.totalTimeMin)}`
                                  : `${entry.progress ?? 0}/${total ?? "?"} ${
                                      key === "books" ? "页" : "集"
                                    }`}
                              </p>
                              {!isGame ? (
                                <Progress value={entry.progress} max={total ?? undefined} className="mt-1.5 h-0.5" />
                              ) : null}
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <div className="grid gap-10 lg:grid-cols-[1.35fr_1fr]">
        <section>
          <SectionHeading eyebrow={`${year}`} title="这一年的节奏" aside={`本月完成 ${monthCompleted}`} href={`/archive/stats/${year}`} />
          {completedThisYear > 0 ? (
            <div className="mt-6 flex items-end gap-2">
            {months.map((month, index) => (
              <div key={month.month} className="group relative flex flex-1 flex-col items-center gap-2">
                <div className="relative flex h-32 w-full items-end">
                  <div
                    className="w-full rounded-t-[3px] transition-all duration-500"
                    style={{
                      height: `${Math.max(2, Math.round((month.total / maxMonth) * 128))}px`,
                      background:
                        index === monthIndex
                          ? "var(--accent)"
                          : "color-mix(in srgb, var(--fg) 22%, transparent)",
                      opacity: index === monthIndex ? 1 : 0.75,
                    }}
                    title={`${month.label} · 完成 ${month.total} 个`}
                  />
                </div>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    index === monthIndex ? "text-accent" : "text-muted/70"
                  }`}
                >
                  {month.month}
                </span>
              </div>
            ))}
            </div>
          ) : (
            <div className="mt-6 flex h-32 items-center justify-center rounded-xl border border-dashed border-line text-xs text-muted">
              今年还没有完成的记录
            </div>
          )}
          <div className="mt-6 grid grid-cols-3 gap-4 border-t border-line pt-5">
            <Metric icon={<TrendingUp className="size-3.5" />} label="本年完成" value={completedThisYear} unit="个" />
            <Metric icon={<Timer className="size-3.5" />} label="累计时长" value={formatHours(overview.totalTimeMin)} />
            <Metric
              icon={<Star className="size-3.5" />}
              label="平均评分"
              value={overview.averageRating ? overview.averageRating.toFixed(1) : "—"}
            />
          </div>
        </section>

        <section>
          <SectionHeading eyebrow="ACTIVITY" title="最近发生" aside={`记录 ${overview.logCount} 次`} href="/archive/timeline" />
          {activity.length ? (
            <ul className="mt-5 divide-y divide-line border-y border-line">
              {activity.map(({ log, item }) => (
                <li key={log.id} className="flex items-baseline gap-3 py-3">
                  <span className="w-16 shrink-0 font-mono text-xs tabular-nums text-muted/75">
                    {formatRelative(log.occurredAt).replace("前", "")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">
                      <span className="text-muted">{LOG_LABELS[log.kind] ?? log.kind} · </span>
                      <span className="font-medium text-ink">{item.title}</span>
                    </p>
                    {log.content ? (
                      <p className="mt-0.5 truncate text-xs text-muted/85">{log.content}</p>
                    ) : null}
                  </div>
                  {log.durationMin ? (
                    <span className="font-mono text-xs tabular-nums text-muted">{log.durationMin}m</span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-6 rounded-xl border border-dashed border-line px-5 py-10 text-center text-sm text-muted">
              还没有活动记录。看完一集、读完一章，这里就会开始生长。
            </p>
          )}
          <div className="mt-4 flex items-center justify-between text-xs text-muted">
            <span>本年活跃 {streak.days} 天</span>
            <span>连续最长 {streak.best} 天</span>
          </div>
        </section>
      </div>

      {!isEmpty ? (
        <section>
          <SectionHeading eyebrow="CURATED" title="片单与精选" aside={`${counts.total} 个游戏`} href="/archive/collections" />
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Link
              href="/archive/collections"
              className="group flex flex-col justify-between rounded-2xl border border-line bg-surface/40 p-5 transition-colors hover:border-line-strong"
            >
              <div className="flex items-center justify-between">
                <Badge variant="gold">Collections</Badge>
                <ArrowUpRight className="size-4 text-muted/50" />
              </div>
              <div className="mt-6">
                <p className="display text-xl leading-snug">整理你的片单</p>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                  把 {year} 年度最佳、重看清单收进一个集合。
                </p>
              </div>
            </Link>
            <Link
              href="/archive/stats"
              className="group flex flex-col justify-between rounded-2xl border border-line bg-surface/40 p-5 transition-colors hover:border-line-strong"
            >
              <div className="flex items-center justify-between">
                <Badge>Statistics</Badge>
                <ArrowUpRight className="size-4 text-muted/50" />
              </div>
              <div className="mt-6">
                <p className="display text-xl leading-snug">看看你的偏好</p>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">评分分布、类型偏好、年度报告。</p>
              </div>
            </Link>
            <Link
              href="/archive/import"
              className="group flex flex-col justify-between rounded-2xl border border-line bg-surface/40 p-5 transition-colors hover:border-line-strong"
            >
              <div className="flex items-center justify-between">
                <Badge>Import</Badge>
                <ArrowUpRight className="size-4 text-muted/50" />
              </div>
              <div className="mt-6">
                <p className="display text-xl leading-snug">导入既有收藏</p>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">Steam、Bangumi、Goodreads CSV。</p>
              </div>
            </Link>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function SectionHeading({
  eyebrow,
  title,
  aside,
  href,
}: {
  eyebrow: string;
  title: string;
  aside?: string;
  href?: string;
}) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h2 className="display mt-1 text-[1.625rem] leading-tight sm:text-[1.75rem]">{title}</h2>
      </div>
      <div className="flex items-center gap-3">
        {aside ? <span className="font-mono text-xs tabular-nums text-muted">{aside}</span> : null}
        {href ? (
          <Link href={href} className="text-xs font-medium text-muted transition-colors hover:text-ink">
            查看 →
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function Metric({
  icon,
  label,
  value,
  unit,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  unit?: string;
}) {
  return (
    <div>
      <p className="flex items-center gap-1.5 text-xs text-muted">
        {icon}
        {label}
      </p>
      <p className="display mt-1.5 text-2xl leading-none tabular-nums sm:text-[1.625rem]">
        {value}
        {unit ? <span className="ml-1 font-sans text-xs text-muted">{unit}</span> : null}
      </p>
    </div>
  );
}

function Onboarding() {
  const items = [
    { section: "games" as const, icon: Gamepad2, type: "game" },
    { section: "movies" as const, icon: Clapperboard, type: "movie" },
    { section: "anime" as const, icon: Sparkles, type: "anime_series" },
    { section: "books" as const, icon: BookOpen, type: "book" },
  ];
  return (
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map(({ section, icon: Icon, type }) => (
        <Link
          key={section}
          href={`/archive/search?type=${type}`}
          data-section={section}
          className="group flex items-center gap-4 rounded-xl border border-line bg-surface/40 p-4 transition-colors hover:border-line-strong"
        >
          <span
            className="grid size-10 place-items-center rounded-full border border-line"
            style={{ color: SECTION_ACCENT[section] }}
          >
            <Icon className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">添加{SECTIONS[section].singular}</p>
            <p className="truncate text-xs text-muted">
              {section === "games" ? "搜索 Steam / IGDB" : section === "books" ? "ISBN 或书名" : "搜索 TMDB / Bangumi"}
            </p>
          </div>
          <ArrowUpRight className="size-4 shrink-0 text-muted/40 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        </Link>
      ))}
    </section>
  );
}
