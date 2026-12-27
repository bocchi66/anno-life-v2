import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  CalendarCheck2,
  Compass,
  Flame,
  HeartPulse,
  Sparkles,
  StickyNote,
  Target,
  Timer,
  Wallet,
} from "lucide-react";
import { ActivityHeatmap } from "@/components/charts/heatmap";
import { PrintButton } from "@/features/stats/print-button";
import { MaskedAmount, PrivacyToggleButton, StatsPrivacyProvider } from "@/features/stats/privacy-amount";
import { getWorkbenchYearStats } from "@/lib/workbench-stats";
import { formatHours } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ year: string }>;
}): Promise<Metadata> {
  const { year } = await params;
  return { title: `${year} 年度人生报告` };
}

export default async function GlobalYearReportPage({
  params,
}: {
  params: Promise<{ year: string }>;
}) {
  const { year: yearParam } = await params;
  const year = Number(yearParam) || new Date().getFullYear();
  const stats = await getWorkbenchYearStats(year);

  const highlights = [
    { label: "完成待办", value: stats.tasks.completed, display: `${stats.tasks.completed}`, accent: "#007AFF", unit: "项" },
    { label: "习惯打卡", value: stats.habits.checkIns, display: `${stats.habits.checkIns}`, accent: "#34C759", unit: "次" },
    { label: "专注投入", value: stats.focus.totalMin, display: formatHours(stats.focus.totalMin), accent: "#AF52DE", unit: `${stats.focus.sessions} 次番茄` },
    { label: "兴趣完成", value: stats.archive.totalCompletedThisYear, display: `${stats.archive.totalCompletedThisYear}`, accent: "#EC4899", unit: "部作品" },
  ];
  const maxHighlight = Math.max(1, ...highlights.map((h) => h.value));

  return (
    <StatsPrivacyProvider>
      <div data-section="stats" className="fade-up mx-auto max-w-4xl space-y-12 pb-20">
        <header className="no-print flex items-center justify-between gap-3">
          <Link
            href={`/stats?year=${year}`}
            className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink"
          >
            <ArrowLeft className="size-3.5" /> 返回数据统计
          </Link>
          <div className="flex items-center gap-2">
            <PrivacyToggleButton />
            <PrintButton />
          </div>
        </header>

        <section className="print-block relative overflow-hidden rounded-3xl border border-line bg-surface/40 px-6 py-14 text-center sm:px-12">
          <div
            className="absolute inset-0 opacity-20"
            style={{ background: "radial-gradient(60% 60% at 50% 0%, var(--accent) 0%, transparent 70%)" }}
          />
          <div className="relative">
            <p className="eyebrow">ANNO · LIFE REVIEW</p>
            <h1 className="display mt-4 text-7xl leading-none sm:text-8xl">{year}</h1>
            <p className="mt-4 text-sm text-muted">我的全站年度人生报告</p>
            <p className="mx-auto mt-8 max-w-2xl text-balance text-lg leading-relaxed text-ink-soft">
              这一年共活跃 <strong className="text-ink">{stats.activeDays}</strong> 天，
              推进了 <strong className="text-ink">{stats.tasks.completed}</strong> 项待办，
              完成 <strong className="text-ink">{stats.habits.checkIns}</strong> 次习惯打卡、
              <strong className="text-ink">{formatHours(stats.focus.totalMin)}</strong> 深度专注，
              并完成了 <strong className="text-ink">{stats.archive.totalCompletedThisYear}</strong> 部兴趣作品。
              {stats.busiestMonth ? `节奏最密集的月份是 ${stats.busiestMonth.label}（${stats.busiestMonth.events} 次记录）。` : ""}
            </p>
          </div>
        </section>

        <section className="print-block grid grid-cols-2 gap-4 sm:grid-cols-4">
          {highlights.map((h) => (
            <div key={h.label} className="rounded-xl border border-line bg-surface/40 p-4">
              <p className="flex items-center gap-1.5 text-xs text-muted">
                <span className="size-1.5 rounded-full" style={{ backgroundColor: h.accent }} />
                {h.label}
              </p>
              <p className="display mt-3 text-4xl leading-none tabular-nums">{h.display}</p>
              <p className="mt-1.5 text-xs text-muted">{h.unit}</p>
              <div className="mt-3 h-0.5 overflow-hidden rounded-full bg-surface-3">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${(h.value / maxHighlight) * 100}%`, backgroundColor: h.accent }}
                />
              </div>
            </div>
          ))}
        </section>

        <section className="print-block grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Fact icon={<Flame className="size-3.5" />} label="活跃天数" value={`${stats.activeDays} 天`} />
          <Fact icon={<Activity className="size-3.5" />} label="最长连续" value={`${stats.longestStreak} 天`} />
          <Fact icon={<Timer className="size-3.5" />} label="运动时长" value={formatHours(stats.health.workoutMin)} />
          <Fact icon={<Sparkles className="size-3.5" />} label="记录总数" value={`${stats.totalEvents} 条`} />
        </section>

        <section className="grid gap-5 sm:grid-cols-2">
          <DimensionCard icon={<CalendarCheck2 className="size-4 text-[#007AFF]" />} title="1. 任务与执行">
            <MetricLine label="本年完成 / 新建" value={`${stats.tasks.completed} / ${stats.tasks.created} 项`} />
            <MetricLine
              label="高优先级完成 (P1/P2)"
              value={`${stats.tasks.byPriority.p1} / ${stats.tasks.byPriority.p2} 项`}
            />
            <MetricLine label="当前待处理" value={`${stats.tasks.openNow} 项`} />
          </DimensionCard>

          <DimensionCard icon={<Timer className="size-4 text-[#AF52DE]" />} title="2. 专注与金币">
            <MetricLine label="完成番茄数" value={`${stats.focus.sessions} 次`} />
            <MetricLine label="累计专注时长" value={`${formatHours(stats.focus.totalMin)} (均 ${stats.focus.avgSessionMin} 分钟)`} />
            <MetricLine label="获得专注金币" value={`+${stats.focus.coinsEarned} 枚`} />
          </DimensionCard>

          <DimensionCard icon={<Flame className="size-4 text-[#34C759]" />} title="3. 习惯坚持">
            <MetricLine
              label="总打卡 / 活跃天数"
              value={`${stats.habits.checkIns} 次 / ${stats.habits.activeDays} 天`}
            />
            {stats.habits.topHabits.slice(0, 3).map((h) => (
              <MetricLine key={h.id} label={h.title} value={`${h.count} ${h.unit ?? "次"}`} />
            ))}
          </DimensionCard>

          <DimensionCard icon={<StickyNote className="size-4 text-[#FF9500]" />} title="4. Memos 与长文档">
            <MetricLine label="闪念记录 / 更新文档" value={`${stats.notes.memos} 条 / ${stats.notes.docsUpdated} 篇`} />
            <div className="pt-1">
              <p className="text-xs text-muted">年度高频标签</p>
              <p className="mt-1 text-sm font-medium text-ink">
                {stats.notes.topTags.length
                  ? stats.notes.topTags.slice(0, 5).map((t) => `#${t.tag}(${t.count})`).join(" · ")
                  : "暂无标签"}
              </p>
            </div>
          </DimensionCard>

          <DimensionCard icon={<Wallet className="size-4 text-[#10B981]" />} title="5. 财务收支与物品">
            <MetricLine
              label="年度收入 / 支出"
              value={
                <>
                  <MaskedAmount cents={stats.finance.incomeCents} /> /{" "}
                  <MaskedAmount cents={stats.finance.expenseCents} />
                </>
              }
            />
            <MetricLine
              label="年度净结余"
              value={<MaskedAmount cents={stats.finance.netCents} signed />}
            />
            <MetricLine
              label={`添置物品 (${stats.assets.purchasedCount} 件)`}
              value={<MaskedAmount cents={stats.assets.purchasedCents} />}
            />
          </DimensionCard>

          <DimensionCard icon={<HeartPulse className="size-4 text-[#FF2D55]" />} title="6. 健康训练与体测">
            <MetricLine
              label="训练次数 / 时长"
              value={`${stats.health.workouts} 次 · ${formatHours(stats.health.workoutMin)}`}
            />
            <MetricLine label="估算消耗" value={`${stats.health.calories.toLocaleString()} kcal`} />
            <MetricLine
              label="平均体重 / 睡眠"
              value={`${stats.health.avgWeightKg !== null ? `${stats.health.avgWeightKg}kg` : "—"} / ${stats.health.avgSleepHours !== null ? `${stats.health.avgSleepHours}h` : "—"}`}
            />
          </DimensionCard>

          <DimensionCard icon={<Target className="size-4 text-[#0EA5E9]" />} title="7. 目标、项目与复盘">
            <MetricLine label="达成目标 / 进行中" value={`${stats.growth.goalsCompleted} / ${stats.growth.activeGoals} 个`} />
            <MetricLine label="完成项目" value={`${stats.growth.projectsCompleted} 个`} />
            <MetricLine
              label="周期复盘"
              value={`${stats.growth.reviewsCount} 篇${stats.growth.reviewsAvgRating !== null ? ` (均 ${stats.growth.reviewsAvgRating}★)` : ""}`}
            />
          </DimensionCard>

          <DimensionCard icon={<Compass className="size-4 text-[#EC4899]" />} title="8. 兴趣档案">
            <MetricLine
              label="完成分布 (游/影/漫/书)"
              value={`${stats.archive.completedThisYear.games} / ${stats.archive.completedThisYear.movies} / ${stats.archive.completedThisYear.anime} / ${stats.archive.completedThisYear.books}`}
            />
            <MetricLine
              label="记录活动 / 均分"
              value={`${stats.archive.logCount} 次 · ${stats.archive.averageRating ? stats.archive.averageRating.toFixed(1) : "—"}`}
            />
            <div className="no-print pt-1">
              <Link
                href={`/archive/stats/${year}`}
                className="text-xs text-muted underline underline-offset-2 hover:text-ink"
              >
                查看兴趣档案专属年度报告 →
              </Link>
            </div>
          </DimensionCard>
        </section>

        <section className="print-block rounded-2xl border border-line bg-surface/40 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="display text-xl">全年活动热力图</h2>
            <span className="font-mono text-xs text-muted">
              {stats.activeDays} 天 · {stats.totalEvents} 次
            </span>
          </div>
          <ActivityHeatmap year={year} data={stats.heatmap} />
        </section>
      </div>
    </StatsPrivacyProvider>
  );
}

function Fact({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface/40 p-4">
      <p className="flex items-center gap-1.5 text-xs text-muted">
        {icon}
        {label}
      </p>
      <p className="display mt-2 text-3xl leading-none tabular-nums">{value}</p>
    </div>
  );
}

function DimensionCard({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="print-block rounded-2xl border border-line bg-surface/40 p-5">
      <h2 className="display flex items-center gap-2 border-b border-line pb-3 text-xl">
        {icon}
        {title}
      </h2>
      <div className="mt-3.5 space-y-2.5 text-sm">{children}</div>
    </div>
  );
}

function MetricLine({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-muted">{label}</span>
      <span className="font-mono text-xs font-medium tabular-nums text-ink">{value}</span>
    </div>
  );
}
