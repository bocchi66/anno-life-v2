import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Clock, Flame, Star, TrendingUp } from "lucide-react";
import { Cover } from "@/components/media/cover";
import { imageSrc } from "@/lib/images";
import { Progress, RingProgress } from "@/components/ui/progress";
import { ActivityHeatmap } from "@/components/charts/heatmap";
import {
  ActivityChart,
  DecadeChart,
  GenrePie,
  MonthlyCompletionsChart,
  RatingDistributionChart,
} from "@/features/stats/charts";
import {
  activityHeatmap,
  activityYearTotals,
  countryDistribution,
  decadeDistribution,
  gameStats,
  genreDistribution,
  monthlyActivity,
  monthlyCompletions,
  overviewStats,
  ratingDistribution,
  readingStats,
  topRated,
} from "@/lib/stats";
import { SECTION_ACCENT, isBookType, type SectionKey } from "@/lib/media";
import { entryHref } from "@/features/library/links";
import { formatHours } from "@/lib/utils";

export const metadata: Metadata = { title: "统计" };
export const dynamic = "force-dynamic";

export default async function StatsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const params = await searchParams;
  const year = Number(params.year) || new Date().getFullYear();

  const [overview, months, activity, ratings, genres, decades, countries, games, reading, heatmap, top, totals] =
    await Promise.all([
      overviewStats(year),
      monthlyCompletions(year),
      monthlyActivity(year),
      ratingDistribution(),
      genreDistribution(8),
      decadeDistribution(),
      countryDistribution(8),
      gameStats(year),
      readingStats(year),
      activityHeatmap(year),
      topRated(year, 10),
      activityYearTotals(year),
    ]);

  const totalCompleted = Object.values(overview.completedThisYear).reduce((sum, n) => sum + n, 0);

  return (
    <div data-section="stats" className="fade-up space-y-12">
      <header className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">STATISTICS</p>
          <h1 className="display mt-1.5 text-4xl leading-[1.08] sm:text-[2.75rem]">{year}</h1>
          <p className="mt-2.5 text-[15px] text-muted">
            这一年，你完成了 {totalCompleted} 个作品，记录了 {totals.count} 次活动。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/archive/stats?year=${year - 1}`}
            className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs text-muted hover:text-ink"
          >
            <ArrowLeft className="size-3" /> {year - 1}
          </Link>
          <Link
            href={`/archive/stats?year=${year + 1}`}
            className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs text-muted hover:text-ink"
          >
            {year + 1} <ArrowRight className="size-3" />
          </Link>
          <Link
            href={`/archive/stats/${year}`}
            className="rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-bg hover:opacity-90"
          >
            年度报告 →
          </Link>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            ["games", "游戏", overview.totals.games, overview.completedThisYear.games],
            ["movies", "影视", overview.totals.movies, overview.completedThisYear.movies],
            ["anime", "动漫", overview.totals.anime, overview.completedThisYear.anime],
            ["books", "书籍", overview.totals.books, overview.completedThisYear.books],
          ] as const
        ).map(([key, label, total, completed]) => (
          <div key={key} data-section={key} className="rounded-xl border border-line bg-surface/40 p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-ink-soft">{label}</span>
              <span className="size-1.5 rounded-full" style={{ backgroundColor: SECTION_ACCENT[key as SectionKey] }} />
            </div>
            <p className="display mt-3 text-3xl leading-none tabular-nums sm:text-[2.125rem]">{total}</p>
            <p className="mt-1.5 text-xs text-muted">本年完成 {completed}</p>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-2 divide-line rounded-2xl border border-line bg-surface/40 sm:grid-cols-4 sm:divide-x">
        <Stat icon={<Clock className="size-3.5" />} label="累计时长" value={formatHours(overview.totalTimeMin)} />
        <Stat icon={<TrendingUp className="size-3.5" />} label={`${year} 年活动`} value={`${totals.minutes ? formatHours(totals.minutes) : "0h"}`} />
        <Stat icon={<Star className="size-3.5" />} label="平均评分" value={overview.averageRating ? overview.averageRating.toFixed(1) : "—"} />
        <Stat icon={<Flame className="size-3.5" />} label="活跃天数" value={`${heatmap.length} 天`} />
      </section>

      <section className="grid gap-8 lg:grid-cols-[1.5fr_1fr]">
        <ChartCard title="每月完成数量" caption="四个板块合计">
          <MonthlyCompletionsChart data={months} />
        </ChartCard>
        <ChartCard title="评分分布" caption="所有评分记录">
          <RatingDistributionChart data={ratings} />
        </ChartCard>
      </section>

      <section className="grid gap-8 lg:grid-cols-3">
        <ChartCard title="类型偏好" caption="出现最多的标签">
          {genres.length ? <GenrePie data={genres} /> : <EmptyChart />}
        </ChartCard>
        <ChartCard title="年代分布" caption="作品发行年代">
          {decades.length ? <DecadeChart data={decades} /> : <EmptyChart />}
        </ChartCard>
        <ChartCard title="每月活动时长" caption="基于日志（不含游戏）">
          <ActivityChart data={activity} />
        </ChartCard>
      </section>

      <section className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <div className="rounded-2xl border border-line bg-surface/40 p-5">
          <div className="mb-4 flex items-end justify-between">
            <div>
              <p className="eyebrow">GAMES</p>
              <h2 className="display mt-1 text-2xl sm:text-[1.625rem]">游玩时长 Top 10</h2>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted">通关率</p>
              <p className="display text-2xl tabular-nums">{games.completionRate}%</p>
            </div>
          </div>
          {games.top.length ? (
            <ol className="space-y-2.5">
              {games.top.map((game, index) => {
                const max = games.top[0]?.minutes || 1;
                return (
                  <li key={game.id}>
                    <Link
                      href={entryHref("games", game.id)}
                      className="group flex items-center gap-3 rounded-lg p-1 transition-colors hover:bg-surface-2/50"
                    >
                      <span className="w-5 shrink-0 font-mono text-xs text-muted/70">{index + 1}</span>
                      <Cover
                        src={imageSrc(game.coverUrl)}
                        title={game.title}
                        type="game"
                        className="h-9 w-14 shrink-0 rounded"
                        sizes="56px"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium group-hover:text-[var(--section)]">{game.title}</p>
                        <div className="mt-1 h-0.5 w-full overflow-hidden rounded-full bg-surface-3">
                          <div
                            className="h-full rounded-full bg-[var(--section)]"
                            style={{ width: `${(game.minutes / max) * 100}%` }}
                          />
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
                        {formatHours(game.minutes)}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          ) : (
            <EmptyChart />
          )}
          <div className="mt-5 grid grid-cols-3 gap-2 border-t border-line pt-4 text-center">
            <div>
              <p className="display text-xl tabular-nums">{games.backlog}</p>
              <p className="mt-0.5 text-xs text-muted">待玩堆积</p>
            </div>
            <div>
              <p className="display text-xl tabular-nums">{games.completedThisYear}</p>
              <p className="mt-0.5 text-xs text-muted">本年通关</p>
            </div>
            <div>
              <p className="display text-xl tabular-nums">{games.platforms[0]?.name ?? "—"}</p>
              <p className="mt-0.5 text-xs text-muted">主要平台</p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface/40 p-5">
          <p className="eyebrow">READING</p>
          <h2 className="display mt-1 text-2xl sm:text-[1.625rem]">阅读专题</h2>
          <div className="mt-6 flex items-center gap-6">
            <RingProgress value={reading.progress} size={92} stroke={5}>
              <span className="display text-lg">{reading.completed}</span>
            </RingProgress>
            <div className="space-y-2 text-sm">
              <p>
                <span className="text-muted">年度目标 </span>
                {reading.goal ? `${reading.goal} 本` : "未设定"}
              </p>
              <p>
                <span className="text-muted">已读页数 </span>
                {reading.pages.toLocaleString()} 页
              </p>
              <p>
                <span className="text-muted">阅读时长 </span>
                {formatHours(reading.minutes)}
              </p>
            </div>
          </div>
          {!reading.goal ? (
            <Link href="/settings" className="mt-4 inline-block text-xs text-muted underline underline-offset-2 hover:text-ink">
              在设置中设定阅读目标 →
            </Link>
          ) : null}
          <div className="mt-6">
            <p className="mb-2 text-xs font-medium text-muted">每月活动时长</p>
            <div className="space-y-1.5">
              {activity.map((month) => {
                const max = Math.max(1, ...activity.map((m) => m.minutes));
                return (
                  <div key={month.month} className="flex items-center gap-2">
                    <span className="w-7 font-mono text-[11px] text-muted/75">{month.month}月</span>
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-3">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${(month.minutes / max) * 100}%`,
                          backgroundColor: SECTION_ACCENT.books,
                        }}
                      />
                    </div>
                    <span className="w-10 text-right font-mono text-[11px] tabular-nums text-muted">
                      {month.minutes}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface/40 p-5">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <p className="eyebrow">CALENDAR</p>
            <h2 className="display mt-1 text-2xl sm:text-[1.625rem]">活动热力图</h2>
          </div>
          <span className="font-mono text-xs text-muted">
            {heatmap.length} 天有记录 · {totals.count} 次
          </span>
        </div>
        <ActivityHeatmap year={year} data={heatmap} />
      </section>

      <section>
        <div className="flex items-end justify-between">
          <div>
            <p className="eyebrow">TOP RATED</p>
            <h2 className="display mt-1 text-2xl sm:text-[1.625rem]">年度高分</h2>
          </div>
          <span className="text-xs text-muted">按我的评分排序</span>
        </div>
        {top.length ? (
          <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-5">
            {top.map((item) => {
              const section = item.type === "game" ? "games" : isBookType(item.type) ? "books" : item.type.startsWith("anime") ? "anime" : "movies";
              return (
                <Link key={item.entryId} href={`/archive/${section}/${item.itemId}`} className="group">
                  <Cover
                    src={imageSrc(item.coverUrl)}
                    title={item.title}
                    type={item.type}
                    eager
                    className="aspect-[2/3] w-full transition-transform duration-500 group-hover:-translate-y-1"
                    sizes="(max-width: 640px) 45vw, 18vw"
                  />
                  <div className="mt-2 flex items-start justify-between gap-2">
                    <p className="truncate text-sm font-medium group-hover:text-[var(--section)]">{item.title}</p>
                    <span className="shrink-0 font-mono text-xs tabular-nums text-accent">
                      {Number(item.rating).toFixed(1)}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          <EmptyChart />
        )}
      </section>

      {countries.length ? (
        <section className="border-t border-line pt-6">
          <p className="eyebrow">ORIGIN</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {countries.map((country) => (
              <span
                key={country.name}
                className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1 text-xs text-muted"
              >
                {country.name}
                <span className="font-mono text-[11px] text-muted/75">{country.value}</span>
              </span>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function ChartCard({
  title,
  caption,
  children,
}: {
  title: string;
  caption?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line bg-surface/40 p-5">
      <div className="mb-4">
        <h2 className="display text-xl">{title}</h2>
        {caption ? <p className="mt-0.5 text-xs text-muted">{caption}</p> : null}
      </div>
      {children}
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="px-5 py-4">
      <p className="flex items-center gap-1.5 text-xs text-muted">
        {icon}
        {label}
      </p>
      <p className="display mt-2 text-2xl leading-none tabular-nums sm:text-[1.625rem]">{value}</p>
    </div>
  );
}

function EmptyChart() {
  return (
    <div className="flex h-[180px] items-center justify-center rounded-xl border border-dashed border-line text-xs text-muted">
      还没有足够的数据
    </div>
  );
}
