import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Clock, Flame, Sparkles, Star } from "lucide-react";
import { Cover } from "@/components/media/cover";
import { imageSrc } from "@/lib/images";
import { ActivityHeatmap } from "@/components/charts/heatmap";
import { PrintButton } from "@/features/stats/print-button";
import { activityYearTotals, yearReport } from "@/lib/stats";
import { SECTIONS, SECTION_ACCENT, isBookType, type SectionKey } from "@/lib/media";
import { formatHours } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ year: string }>;
}): Promise<Metadata> {
  const { year } = await params;
  return { title: `${year} 年度报告` };
}

export default async function YearReportPage({
  params,
}: {
  params: Promise<{ year: string }>;
}) {
  const { year: yearParam } = await params;
  const year = Number(yearParam) || new Date().getFullYear();
  const [report, totals] = await Promise.all([yearReport(year), activityYearTotals(year)]);
  const { overview, months, genres, top, games, reading, heatmap, countries } = report;

  const sectionCounts = (
    [
      ["games", "游戏", overview.completedThisYear.games],
      ["movies", "影视", overview.completedThisYear.movies],
      ["anime", "动漫", overview.completedThisYear.anime],
      ["books", "书籍", overview.completedThisYear.books],
    ] as const
  );
  const maxSection = Math.max(1, ...sectionCounts.map(([, , value]) => value));
  const totalCompleted = sectionCounts.reduce((sum, [, , value]) => sum + value, 0);
  const busiestMonth = [...months].sort((a, b) => b.total - a.total)[0];
  const topGenre = genres[0];

  return (
    <div data-section="stats" className="fade-up mx-auto max-w-4xl space-y-14 pb-20">
      <header className="flex items-start justify-between">
        <Link href="/archive/stats" className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink">
          <ArrowLeft className="size-3.5" /> 统计
        </Link>
        <PrintButton />
      </header>

      <section className="print-block relative overflow-hidden rounded-3xl border border-line bg-surface/40 px-6 py-14 text-center sm:px-12">
        <div
          className="absolute inset-0 opacity-20"
          style={{ background: "radial-gradient(60% 60% at 50% 0%, var(--accent) 0%, transparent 70%)" }}
        />
        <div className="relative">
          <p className="eyebrow">ANNO · REVIEW</p>
          <h1 className="display mt-4 text-7xl leading-none sm:text-8xl">{year}</h1>
          <p className="mt-4 text-sm text-muted">我的年度档案</p>
          <p className="mx-auto mt-8 max-w-xl text-balance text-lg leading-relaxed text-ink-soft">
            这一年完成了 <strong className="text-ink">{totalCompleted}</strong> 个作品，
            累计投入 <strong className="text-ink">{formatHours(overview.totalTimeMin)}</strong>，
            留下了 <strong className="text-ink">{totals.count}</strong> 条记录。
            {busiestMonth?.total ? `最忙碌的月份是 ${busiestMonth.label}。` : ""}
          </p>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {sectionCounts.map(([key, label, value]) => (
          <div key={key} className="rounded-xl border border-line p-4">
            <p className="flex items-center gap-1.5 text-xs text-muted">
              <span className="size-1.5 rounded-full" style={{ backgroundColor: SECTION_ACCENT[key as SectionKey] }} />
              {SECTIONS[key as SectionKey].label}
            </p>
            <p className="display mt-3 text-4xl leading-none tabular-nums">{value}</p>
            <p className="mt-1.5 text-xs text-muted">本年完成</p>
            <div className="mt-3 h-0.5 overflow-hidden rounded-full bg-surface-3">
              <div
                className="h-full rounded-full"
                style={{ width: `${(value / maxSection) * 100}%`, backgroundColor: SECTION_ACCENT[key as SectionKey] }}
              />
            </div>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Fact icon={<Clock className="size-3.5" />} label="总时长" value={formatHours(overview.totalTimeMin)} />
        <Fact icon={<Flame className="size-3.5" />} label="活跃天数" value={`${heatmap.length} 天`} />
        <Fact
          icon={<Star className="size-3.5" />}
          label="平均评分"
          value={overview.averageRating ? overview.averageRating.toFixed(1) : "—"}
        />
        <Fact icon={<Sparkles className="size-3.5" />} label="记录条数" value={String(totals.count)} />
      </section>

      {top.length ? (
        <section className="print-block">
          <div className="flex items-end justify-between border-b border-line pb-3">
            <h2 className="display text-2xl">年度最爱</h2>
            <span className="font-mono text-xs text-muted">TOP {Math.min(6, top.length)}</span>
          </div>
          <div className="mt-6 grid grid-cols-3 gap-4 sm:grid-cols-6">
            {top.slice(0, 6).map((item) => {
              const section = item.type === "game" ? "games" : isBookType(item.type) ? "books" : item.type.startsWith("anime") ? "anime" : "movies";
              return (
                <div key={item.entryId}>
                  <Cover
                    src={imageSrc(item.coverUrl)}
                    title={item.title}
                    type={item.type}
                    className="aspect-[2/3] w-full"
                    sizes="160px"
                  />
                  <p className="mt-2 truncate text-[13px] font-medium">{item.title}</p>
                  <p className="font-mono text-xs text-accent">{Number(item.rating).toFixed(1)}</p>
                  <Link href={`/archive/${section}/${item.itemId}`} className="sr-only">
                    {item.title}
                  </Link>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="print-block grid gap-8 sm:grid-cols-2">
        <div>
          <h2 className="display border-b border-line pb-3 text-2xl">月度节奏</h2>
          {totalCompleted > 0 ? (
            <div className="mt-5 flex items-end gap-1.5">
              {months.map((month) => {
                const max = Math.max(1, ...months.map((m) => m.total));
                return (
                  <div key={month.month} className="flex flex-1 flex-col items-center gap-1.5">
                    <div className="flex w-full items-end">
                      <div
                        className="w-full rounded-t-[2px] bg-[var(--accent)]"
                        style={{
                          height: `${Math.max(2, Math.round((month.total / max) * 112))}px`,
                          opacity: 0.35 + (month.total / max) * 0.5,
                        }}
                      />
                    </div>
                    <span className="font-mono text-[11px] text-muted">{month.month}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-5 flex h-28 items-center justify-center rounded-xl border border-dashed border-line text-xs text-muted">
              这一年还没有完成的记录
            </div>
          )}
        </div>
        <div>
          <h2 className="display border-b border-line pb-3 text-2xl">关键词</h2>
          <div className="mt-5 flex flex-wrap gap-2">
            {genres.map((genre, index) => (
              <span
                key={genre.name}
                className="rounded-full border border-line px-3 py-1 text-xs"
                style={{ fontSize: `${Math.max(11, 16 - index)}px`, color: index === 0 ? "var(--accent)" : undefined }}
              >
                {genre.name}
                <span className="ml-1.5 font-mono text-[11px] text-muted/75">{genre.value}</span>
              </span>
            ))}
          </div>
          {countries.length ? (
            <p className="mt-5 text-xs leading-relaxed text-muted">
              主要来源：{countries.map((country) => country.name).join("、")}
            </p>
          ) : null}
        </div>
      </section>

      <section className="print-block">
        <h2 className="display border-b border-line pb-3 text-2xl">活动日历</h2>
        <div className="mt-5">
          <ActivityHeatmap year={year} data={heatmap} />
        </div>
      </section>

      <section className="print-block grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-line p-5">
          <p className="eyebrow">GAMES</p>
          <div className="mt-3 flex items-end justify-between">
            <p className="display text-3xl tabular-nums">{games.completedThisYear}</p>
            <p className="text-xs text-muted">本年通关</p>
          </div>
          <p className="mt-2 text-xs text-muted">
            通关率 {games.completionRate}% · 待玩堆积 {games.backlog}
          </p>
          {games.top[0] ? (
            <p className="mt-4 text-xs text-muted">
              玩得最久：<span className="text-ink">{games.top[0].title}</span>（{formatHours(games.top[0].minutes)}）
            </p>
          ) : null}
        </div>
        <div className="rounded-xl border border-line p-5">
          <p className="eyebrow">READING</p>
          <div className="mt-3 flex items-end justify-between">
            <p className="display text-3xl tabular-nums">{reading.completed}</p>
            <p className="text-xs text-muted">本年读完</p>
          </div>
          <p className="mt-2 text-xs text-muted">
            {reading.pages.toLocaleString()} 页 · {formatHours(reading.minutes)}
            {reading.goal ? ` · 目标 ${reading.goal} 本` : ""}
          </p>
        </div>
      </section>

      {topGenre ? (
        <p className="border-t border-line pt-6 text-center text-sm text-muted">
          这一年，你最常看的是 <span className="text-accent">{topGenre.name}</span>。
        </p>
      ) : null}

      <footer className="border-t border-line pt-6 text-center">
        <p className="display text-xl">Anon Life</p>
        <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.2em] text-muted">
          personal archive · {year}
        </p>
      </footer>
    </div>
  );
}

function Fact({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line p-4">
      <p className="flex items-center gap-1.5 text-xs text-muted">
        {icon}
        {label}
      </p>
      <p className="display mt-2 text-2xl leading-none tabular-nums">{value}</p>
    </div>
  );
}
