import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CalendarCheck2,
  Compass,
  Flame,
  HeartPulse,
  StickyNote,
  Timer,
  Wallet,
} from "lucide-react";
import { ActivityHeatmap } from "@/components/charts/heatmap";
import { MaskedAmount, PrivacyToggleButton, StatsPrivacyProvider } from "@/features/stats/privacy-amount";
import {
  WorkbenchExpenseCategoryChart,
  WorkbenchFinanceChart,
  WorkbenchFocusHealthChart,
  WorkbenchModulePieChart,
  WorkbenchMonthlyOutputChart,
} from "@/features/stats/workbench-charts-lazy";
import { getWorkbenchYearStats } from "@/lib/workbench-stats";
import { formatHours } from "@/lib/utils";

export const metadata: Metadata = { title: "数据统计" };
export const dynamic = "force-dynamic";

export default async function GlobalStatsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const params = await searchParams;
  const year = Number(params.year) || new Date().getFullYear();
  const stats = await getWorkbenchYearStats(year);

  const combinedTimeMin = stats.focus.totalMin + stats.health.workoutMin;
  const maxHabitCount = Math.max(1, ...stats.habits.topHabits.map((h) => h.count));

  return (
    <StatsPrivacyProvider>
      <div data-section="stats" className="fade-up space-y-12">
        <header className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">WORKBENCH · STATISTICS</p>
            <h1 className="display mt-1.5 text-4xl leading-[1.08] sm:text-[2.75rem]">{year}</h1>
            <p className="mt-2.5 text-[15px] text-muted">
              全年共产生 {stats.totalEvents} 条记录，覆盖 {stats.activeDays} 个活跃日
              {stats.busiestMonth ? `，最充实的月份是 ${stats.busiestMonth.label}` : ""}。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/stats?year=${year - 1}`}
              className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs text-muted hover:text-ink"
            >
              <ArrowLeft className="size-3" /> {year - 1}
            </Link>
            <Link
              href={`/stats?year=${year + 1}`}
              className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs text-muted hover:text-ink"
            >
              {year + 1} <ArrowRight className="size-3" />
            </Link>
            <PrivacyToggleButton />
            <Link
              href={`/stats/${year}`}
              className="rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-bg hover:opacity-90"
            >
              年度报告 →
            </Link>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <PillarCard
            icon={<CalendarCheck2 className="size-3.5 text-[#007AFF]" />}
            label="待办与专注"
            value={`${stats.tasks.completed} 项`}
            sub={`专注 ${stats.focus.sessions} 次 · ${formatHours(stats.focus.totalMin)}`}
            href="/tasks"
          />
          <PillarCard
            icon={<StickyNote className="size-3.5 text-[#FF9500]" />}
            label="笔记与成长"
            value={`${stats.notes.memos + stats.notes.docsUpdated} 篇`}
            sub={`目标达成 ${stats.growth.goalsCompleted} · 复盘 ${stats.growth.reviewsCount}`}
            href="/memos"
          />
          <PillarCard
            icon={<Wallet className="size-3.5 text-[#10B981]" />}
            label="财务与健康"
            value={<MaskedAmount cents={stats.finance.netCents} signed />}
            sub={`训练 ${stats.health.workouts} 次 · ${formatHours(stats.health.workoutMin)}`}
            href="/finance"
          />
          <PillarCard
            icon={<Compass className="size-3.5 text-[#EC4899]" />}
            label="兴趣档案"
            value={`${stats.archive.totalCompletedThisYear} 部`}
            sub={`日志 ${stats.archive.logCount} 次 · 耗时 ${formatHours(stats.archive.loggedTimeMin)}`}
            href={`/archive/stats?year=${year}`}
          />
        </section>

        <section className="grid grid-cols-2 divide-line rounded-2xl border border-line bg-surface/40 sm:grid-cols-4 sm:divide-x">
          <Stat icon={<Flame className="size-3.5" />} label="活跃天数" value={`${stats.activeDays} 天`} />
          <Stat icon={<Activity className="size-3.5" />} label="最长连续" value={`${stats.longestStreak} 天`} />
          <Stat
            icon={<Timer className="size-3.5" />}
            label="专注 + 运动"
            value={formatHours(combinedTimeMin)}
          />
          <Stat
            icon={<CalendarCheck2 className="size-3.5" />}
            label="习惯打卡"
            value={`${stats.habits.checkIns} 次`}
          />
        </section>

        <section className="grid gap-8 lg:grid-cols-[1.5fr_1fr]">
          <ChartCard title="每月产出趋势" caption="待办完成 · 笔记与长文档 · 兴趣完成">
            <WorkbenchMonthlyOutputChart data={stats.monthlyOutput} />
          </ChartCard>
          <ChartCard title="板块活跃占比" caption="按当年记录次数分布">
            {stats.moduleDistribution.length ? (
              <WorkbenchModulePieChart data={stats.moduleDistribution} />
            ) : (
              <EmptyChart />
            )}
          </ChartCard>
        </section>

        <section className="grid gap-8 lg:grid-cols-3">
          <ChartCard title="专注与运动时长" caption="每月累计小时数（h）">
            <WorkbenchFocusHealthChart data={stats.monthlyOutput} />
          </ChartCard>
          <ChartCard title="月度收支趋势" caption="收入与支出对比（支持右上角脱敏）">
            <WorkbenchFinanceChart data={stats.finance.monthly} />
          </ChartCard>
          <ChartCard title="支出分类 Top 6" caption="当年消费分布">
            {stats.finance.topExpenseCategories.length ? (
              <WorkbenchExpenseCategoryChart data={stats.finance.topExpenseCategories} />
            ) : (
              <EmptyChart />
            )}
          </ChartCard>
        </section>

        <section className="rounded-2xl border border-line bg-surface/40 p-5">
          <div className="mb-4 flex items-end justify-between">
            <div>
              <p className="eyebrow">CALENDAR</p>
              <h2 className="display mt-1 text-2xl sm:text-[1.625rem]">全站活动热力图</h2>
            </div>
            <span className="font-mono text-xs text-muted">
              {stats.activeDays} 天有记录 · {stats.totalEvents} 次
            </span>
          </div>
          <ActivityHeatmap year={year} data={stats.heatmap} />
        </section>

        <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-line bg-surface/40 p-5">
            <div className="mb-4 flex items-end justify-between">
              <div>
                <p className="eyebrow">HABITS</p>
                <h2 className="display mt-1 text-2xl">习惯坚持 Top 6</h2>
              </div>
              <Link href="/habits" className="text-xs text-muted hover:text-ink">
                习惯面板 →
              </Link>
            </div>
            {stats.habits.topHabits.length ? (
              <ol className="space-y-3">
                {stats.habits.topHabits.map((habit) => (
                  <li key={habit.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2 font-medium text-ink">
                        <span
                          className="size-2 rounded-full"
                          style={{ backgroundColor: habit.color }}
                        />
                        {habit.title}
                      </span>
                      <span className="font-mono text-xs text-muted">
                        {habit.count} {habit.unit ?? "次"}
                      </span>
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-surface-3">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${(habit.count / maxHabitCount) * 100}%`,
                          backgroundColor: habit.color,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyChart />
            )}
          </div>

          <div className="rounded-2xl border border-line bg-surface/40 p-5">
            <div className="mb-4 flex items-end justify-between">
              <div>
                <p className="eyebrow">FINANCE &amp; ASSETS</p>
                <h2 className="display mt-1 text-2xl">财务与物品总览</h2>
              </div>
              <Link href="/finance" className="text-xs text-muted hover:text-ink">
                财务明细 →
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-line bg-surface/50 p-3.5">
                <p className="text-xs text-muted">年度总收入</p>
                <p className="display mt-2 text-2xl tabular-nums text-[#34C759]">
                  <MaskedAmount cents={stats.finance.incomeCents} />
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface/50 p-3.5">
                <p className="text-xs text-muted">年度总支出</p>
                <p className="display mt-2 text-2xl tabular-nums text-[#FF3B30]">
                  <MaskedAmount cents={stats.finance.expenseCents} />
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface/50 p-3.5">
                <p className="text-xs text-muted">当年新购物品 ({stats.assets.purchasedCount} 件)</p>
                <p className="display mt-2 text-2xl tabular-nums">
                  <MaskedAmount cents={stats.assets.purchasedCents} />
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface/50 p-3.5">
                <p className="text-xs text-muted">在用总资产 ({stats.assets.inUseCount} 件)</p>
                <p className="display mt-2 text-2xl tabular-nums">
                  <MaskedAmount cents={stats.assets.inUseCents} />
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-surface/40 p-5">
            <div className="mb-4 flex items-end justify-between">
              <div>
                <p className="eyebrow">HEALTH</p>
                <h2 className="display mt-1 text-2xl">健康与体测摘要</h2>
              </div>
              <Link href="/health" className="text-xs text-muted hover:text-ink">
                健康面板 →
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <MiniMetric icon={<HeartPulse className="size-3.5" />} label="训练次数" value={`${stats.health.workouts} 次`} />
              <MiniMetric label="训练时长" value={formatHours(stats.health.workoutMin)} />
              <MiniMetric label="估算消耗" value={`${stats.health.calories.toLocaleString()} kcal`} />
              <MiniMetric label="体测记录" value={`${stats.health.metricDays} 天`} />
              <MiniMetric
                label="平均体重"
                value={stats.health.avgWeightKg !== null ? `${stats.health.avgWeightKg} kg` : "—"}
              />
              <MiniMetric
                label="平均睡眠"
                value={stats.health.avgSleepHours !== null ? `${stats.health.avgSleepHours} h` : "—"}
              />
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-surface/40 p-5">
            <div className="mb-4 flex items-end justify-between">
              <div>
                <p className="eyebrow">GROWTH &amp; TAGS</p>
                <h2 className="display mt-1 text-2xl">成长与高频标签</h2>
              </div>
              <Link href="/goals" className="text-xs text-muted hover:text-ink">
                目标 OKR →
              </Link>
            </div>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl border border-line bg-surface/50 p-3">
                <p className="display text-2xl tabular-nums">{stats.growth.goalsCompleted}</p>
                <p className="mt-0.5 text-xs text-muted">达成目标</p>
              </div>
              <div className="rounded-xl border border-line bg-surface/50 p-3">
                <p className="display text-2xl tabular-nums">{stats.growth.projectsCompleted}</p>
                <p className="mt-0.5 text-xs text-muted">完成项目</p>
              </div>
              <div className="rounded-xl border border-line bg-surface/50 p-3">
                <p className="display text-2xl tabular-nums">{stats.growth.reviewsCount}</p>
                <p className="mt-0.5 text-xs text-muted">周期复盘</p>
              </div>
            </div>
            <div className="mt-4">
              <p className="mb-2 text-xs text-muted">年度 Memo 高频标签</p>
              {stats.notes.topTags.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {stats.notes.topTags.map((t) => (
                    <Link
                      key={t.tag}
                      href={`/memos?tag=${encodeURIComponent(t.tag)}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs text-muted transition-colors hover:border-line-strong hover:text-ink"
                    >
                      <span>#{t.tag}</span>
                      <span className="font-mono text-[11px] opacity-75">{t.count}</span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted/75">暂无标签统计</p>
              )}
            </div>
          </div>
        </section>
      </div>
    </StatsPrivacyProvider>
  );
}

function PillarCard({
  icon,
  label,
  value,
  sub,
  href,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  sub: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="group rounded-xl border border-line bg-surface/40 p-4 transition-colors hover:border-line-strong hover:bg-surface/70"
    >
      <div className="flex items-center justify-between text-xs text-muted">
        <span className="flex items-center gap-1.5 font-medium text-ink-soft">{label}</span>
        {icon}
      </div>
      <p className="display mt-3 text-3xl leading-none tabular-nums sm:text-[2.125rem]">{value}</p>
      <p className="mt-1.5 truncate text-xs text-muted">{sub}</p>
    </Link>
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

function MiniMetric({
  icon,
  label,
  value,
}: {
  icon?: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface/50 p-3">
      <p className="flex items-center gap-1 text-xs text-muted">
        {icon}
        {label}
      </p>
      <p className="display mt-1.5 text-xl tabular-nums">{value}</p>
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
