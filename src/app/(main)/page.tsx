import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  CalendarCheck2,
  CalendarDays,
  CalendarRange,
  ChartNoAxesColumn,
  Clapperboard,
  Coins,
  Compass,
  FileText,
  Flame,
  FolderKanban,
  Gamepad2,
  HeartPulse,
  Package,
  Plus,
  RotateCcw,
  Sparkles,
  StickyNote,
  Target,
  Wallet,
} from "lucide-react";
import { Cover } from "@/components/media/cover";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { HomeHabitsCard, HomeMemosCard, HomeTasksCard } from "@/features/dashboard/home-widgets";
import { getDashboardSnapshot } from "@/lib/dashboard";
import { SECTIONS, entryDetailHref, type SectionKey } from "@/lib/media";
import { getWorkbenchPreferences } from "@/lib/settings";
import { DEFAULT_WORKBENCH_PREFERENCES, type WorkbenchModuleId } from "@/lib/workbench-prefs";
import { formatHours } from "@/lib/utils";

export const metadata: Metadata = { title: "今日总览" };
export const dynamic = "force-dynamic";

function greeting(hour: number) {
  if (hour < 5) return "夜深了";
  if (hour < 11) return "早上好";
  if (hour < 14) return "中午好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

export default async function WorkbenchHomePage() {
  const now = new Date();
  const [snapshot, prefs] = await Promise.all([
    getDashboardSnapshot(),
    getWorkbenchPreferences().catch(() => DEFAULT_WORKBENCH_PREFERENCES),
  ]);
  const {
    todayYmd,
    year,
    openTaskCount,
    todayTaskCount,
    tasks,
    memoCount,
    memoWeekCount,
    docCount,
    memos,
    availableTags,
    habits,
    overview,
    continuing,
  } = snapshot;

  const hiddenSet = new Set<WorkbenchModuleId>(prefs.hiddenModules);
  const showTasks = !hiddenSet.has("tasks");
  const showMemos = !hiddenSet.has("memos");
  const showDocs = !hiddenSet.has("docs");
  const showHabits = !hiddenSet.has("habits");
  const showArchive = !hiddenSet.has("archive");

  const totalArchive = Object.values(overview.totals).reduce((sum, n) => sum + n, 0);
  const completedThisYear = Object.values(overview.completedThisYear).reduce((sum, n) => sum + n, 0);
  const continuingFlat = (Object.keys(SECTIONS) as SectionKey[])
    .flatMap((key) => continuing[key].map((entry) => ({ key, ...entry })))
    .slice(0, 6);

  const summaryParts: string[] = [];
  if (showTasks) summaryParts.push(`今日待办 ${todayTaskCount} 项（共 ${openTaskCount} 项未完成）`);
  if (showMemos) summaryParts.push(`本周闪念 ${memoWeekCount} 条`);
  if (showArchive) summaryParts.push(`兴趣档案收录 ${totalArchive} 个作品`);

  const kpiCards = [
    showTasks
      ? { key: "tasks", label: "进行中待办", value: openTaskCount, unit: "项", href: "/tasks", accent: "var(--apple-blue)" }
      : null,
    showMemos || showDocs
      ? { key: "memos", label: "Memos & 长文档", value: memoCount + docCount, unit: "篇", href: showMemos ? "/memos" : "/memos/docs", accent: "var(--apple-orange)" }
      : null,
    showArchive
      ? { key: "archive", label: "兴趣档案收录", value: totalArchive, unit: "部", href: "/archive", accent: "var(--apple-pink)" }
      : null,
    showArchive
      ? { key: "stats", label: `${year} 年完成`, value: completedThisYear, unit: "部", href: "/archive/stats", accent: "var(--apple-green)" }
      : null,
  ].filter((c): c is NonNullable<typeof c> => Boolean(c));

  const moduleCards: Array<{
    id: WorkbenchModuleId;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
    title: string;
    desc: string;
    badge: string;
  }> = [
    { id: "tasks", href: "/tasks", icon: CalendarCheck2, title: "日历待办规划", desc: "月/周/日历、清单、四象限、看板", badge: "M1" },
    { id: "calendar", href: "/calendar", icon: CalendarRange, title: "人生日历", desc: "按日回顾全系统与兴趣档案足迹", badge: "全系统" },
    { id: "timeline", href: "/timeline", icon: CalendarDays, title: "时间线", desc: "全工作台与兴趣档案按日活动流", badge: "全系统" },
    { id: "stats", href: "/stats", icon: ChartNoAxesColumn, title: "数据统计", desc: "多维度图表、热力图与年度人生报告", badge: "全系统" },
    { id: "memos", href: "/memos", icon: StickyNote, title: "Memos 闪念流", desc: "Markdown 卡片流、热力图与标签树", badge: "M1" },
    { id: "docs", href: "/memos/docs", icon: FileText, title: "长文档与知识", desc: "底层逻辑、自我认知与里程碑笔记", badge: "M1" },
    { id: "archive", href: "/archive", icon: Compass, title: "兴趣档案", desc: "游戏、影视、动漫、书籍与年度报告", badge: "已整合" },
    { id: "goals", href: "/goals", icon: Target, title: "目标 OKR", desc: "专注领域、长期目标与关键结果", badge: "M2" },
    { id: "projects", href: "/projects", icon: FolderKanban, title: "我的项目", desc: "跨周项目推进与 M1 待办关联", badge: "M2" },
    { id: "habits", href: "/habits", icon: Flame, title: "习惯打卡", desc: "每日/每周习惯、连续记录与热力图", badge: "M2" },
    { id: "reviews", href: "/reviews", icon: RotateCcw, title: "周期复盘力", desc: "周/月/季/年自动聚合复盘模板", badge: "M2" },
    { id: "finance", href: "/finance", icon: Wallet, title: "财务账户", desc: "收支账单、预算与微信/支付宝 CSV 导入", badge: "M3" },
    { id: "assets", href: "/assets", icon: Package, title: "物品账户", desc: "耐用品与订阅清单，日均持有成本核算", badge: "M3" },
    { id: "health", href: "/health", icon: HeartPulse, title: "健康账户", desc: "身体指标趋势、动作仓库与训练日志", badge: "M3" },
    { id: "focus", href: "/focus", icon: Coins, title: "专注与金币商店", desc: "番茄钟专注发币、账本与奖励兑换", badge: "M3" },
  ];
  const visibleModules = moduleCards.filter((m) => !hiddenSet.has(m.id));
  const hasLeftWidgets = showTasks || showHabits || showArchive;
  const hasRightWidgets = showMemos || showArchive;

  const dateText = now.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  });

  return (
    <div className="fade-up space-y-10">
      <header className="flex flex-col gap-5 border-b border-line pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">
            {prefs.displayName !== "Anon Life" ? `${prefs.displayName} · ${dateText}` : dateText}
          </p>
          <h1 className="display mt-2 text-4xl leading-[1.08] sm:text-[2.75rem]">
            {greeting(now.getHours())}
            <span className="text-[var(--accent)]">。</span>
          </h1>
          <p className="mt-2.5 text-[15px] text-muted">
            {summaryParts.length ? `${summaryParts.join(" · ")}。` : "已进入精简视图，可在设置中调整工作台展示模块。"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showTasks ? (
            <Button asChild size="sm" variant="outline">
              <Link href="/tasks">
                <CalendarCheck2 className="size-3.5" />
                日历待办
              </Link>
            </Button>
          ) : null}
          {showMemos ? (
            <Button asChild size="sm" variant="outline">
              <Link href="/memos">
                <StickyNote className="size-3.5" />
                Memos 流
              </Link>
            </Button>
          ) : null}
          {showArchive ? (
            <Button asChild size="sm" variant="accent">
              <Link href="/archive/search">
                <Plus className="size-3.5" />
                添加兴趣记录
              </Link>
            </Button>
          ) : null}
        </div>
      </header>

      {kpiCards.length ? (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {kpiCards.map((card) => (
            <KpiCard
              key={card.key}
              label={card.label}
              value={card.value}
              unit={card.unit}
              href={card.href}
              accent={card.accent}
            />
          ))}
        </section>
      ) : null}

      {hasLeftWidgets || hasRightWidgets ? (
        <div
          className={
            hasLeftWidgets && hasRightWidgets
              ? "grid gap-8 lg:grid-cols-[1.25fr_1fr]"
              : "grid gap-8"
          }
        >
          {hasLeftWidgets ? (
            <div className="space-y-8">
              {showTasks ? (
                <HomeTasksCard
                  initialTasks={tasks}
                  initialOpenCount={openTaskCount}
                  todayYmd={todayYmd}
                />
              ) : null}

              {showHabits ? <HomeHabitsCard initialHabits={habits} todayYmd={todayYmd} /> : null}

              {showArchive ? (
                <section className="surface-card p-5">
                  <div className="flex items-center justify-between border-b border-line pb-3">
                    <div>
                      <p className="eyebrow">ARCHIVE · CONTINUE</p>
                      <h2 className="mt-1 text-lg font-semibold tracking-tight">正在继续</h2>
                    </div>
                    <Link href="/archive" className="text-xs font-medium text-[var(--accent)] hover:underline">
                      打开兴趣档案 →
                    </Link>
                  </div>
                  {continuingFlat.length ? (
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      {continuingFlat.map(({ key, entry, item, videoDetail, bookDetail }) => {
                        const isGame = key === "games";
                        const total =
                          entry.progressTotal ??
                          videoDetail?.episodesCount ??
                          bookDetail?.pageCount ??
                          null;
                        return (
                          <Link
                            key={entry.id}
                            href={entryDetailHref(key, item.id)}
                            data-section={key}
                            className="group flex items-center gap-3 rounded-xl border border-line bg-surface-2/40 p-2.5 transition-colors hover:border-line-strong"
                          >
                            <Cover
                              src={item.coverUrl}
                              title={item.title}
                              type={item.type}
                              className="h-14 w-10 shrink-0 rounded-md"
                              sizes="40px"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium group-hover:text-[var(--section)]">
                                {item.title}
                              </p>
                              <p className="mt-0.5 font-mono text-xs text-muted">
                                {isGame
                                  ? formatHours(entry.totalTimeMin)
                                  : `${entry.progress ?? 0}/${total ?? "?"} ${key === "books" ? "页" : "集"}`}
                              </p>
                              {!isGame ? (
                                <Progress value={entry.progress} max={total ?? undefined} className="mt-1.5" />
                              ) : null}
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-4 py-6 text-center text-sm text-muted">暂无进行中的作品</p>
                  )}
                </section>
              ) : null}
            </div>
          ) : null}

          {hasRightWidgets ? (
            <div className="space-y-8">
              {showMemos ? <HomeMemosCard initialMemos={memos} availableTags={availableTags} /> : null}

              {showArchive ? (
                <section className="surface-card p-5">
                  <p className="eyebrow">QUICK LIBRARY</p>
                  <h2 className="mt-1 text-lg font-semibold tracking-tight">兴趣档案板块</h2>
                  <div className="mt-4 grid grid-cols-2 gap-2.5">
                    {(
                      [
                        ["games", Gamepad2],
                        ["movies", Clapperboard],
                        ["anime", Sparkles],
                        ["books", BookOpen],
                      ] as const
                    ).map(([key, Icon]) => {
                      const section = SECTIONS[key];
                      return (
                        <Link
                          key={key}
                          href={section.href}
                          data-section={key}
                          className="group flex items-center gap-3 rounded-xl border border-line bg-surface-2/40 px-3.5 py-3 transition-colors hover:border-line-strong"
                        >
                          <Icon className="size-4 shrink-0 text-[var(--section)]" />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-ink">{section.label}</p>
                            <p className="font-mono text-xs text-muted">{overview.totals[key]}</p>
                          </div>
                          <ArrowUpRight className="size-3.5 text-muted/40 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                        </Link>
                      );
                    })}
                  </div>
                </section>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <section>
        <div className="mb-4 flex items-end justify-between">
          <div>
            <p className="eyebrow">LIFE OS · MODULES</p>
            <h2 className="display mt-1 text-2xl">工作台模块矩阵</h2>
          </div>
          <span className="text-xs text-muted">
            {visibleModules.length === moduleCards.length
              ? "M1 / M2 / M3 全模块已上线"
              : `已展示 ${visibleModules.length} / ${moduleCards.length} 个模块`}
          </span>
        </div>
        {visibleModules.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {visibleModules.map((mod) => (
              <ModuleCard
                key={mod.id}
                href={mod.href}
                icon={mod.icon}
                title={mod.title}
                desc={mod.desc}
                badge={mod.badge}
                active
              />
            ))}
          </div>
        ) : (
          <div className="surface-card flex flex-col items-center justify-center gap-3 p-8 text-center">
            <p className="text-sm text-muted">当前所有模块均已在设置中隐藏。</p>
            <Button asChild size="sm" variant="outline">
              <Link href="/settings">前往设置开启模块</Link>
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}

function KpiCard({
  label,
  value,
  unit,
  href,
  accent,
}: {
  label: string;
  value: number;
  unit: string;
  href: string;
  accent: string;
}) {
  return (
    <Link href={href} className="surface-card group p-4 transition-colors hover:border-line-strong">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted">{label}</span>
        <span className="size-2 rounded-full" style={{ backgroundColor: accent }} />
      </div>
      <p className="display mt-2.5 text-3xl leading-none tabular-nums">
        {value}
        <span className="ml-1 font-sans text-xs font-normal text-muted">{unit}</span>
      </p>
    </Link>
  );
}

function ModuleCard({
  href,
  icon: Icon,
  title,
  desc,
  badge,
  active = false,
}: {
  href?: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  desc: string;
  badge: string;
  active?: boolean;
  extraIcons?: Array<React.ComponentType<{ className?: string }>>;
}) {
  const inner = (
    <div
      className={`surface-card flex h-full flex-col justify-between p-4 transition-colors ${
        active ? "hover:border-line-strong" : "opacity-65"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <Icon className={`size-4 ${active ? "text-[var(--accent)]" : "text-muted"}`} />
        <Badge variant={active ? "section" : "outline"}>{badge}</Badge>
      </div>
      <div className="mt-4">
        <p className="text-sm font-semibold text-ink">{title}</p>
        <p className="mt-1 text-xs leading-relaxed text-muted">{desc}</p>
      </div>
    </div>
  );

  return href ? <Link href={href}>{inner}</Link> : inner;
}
