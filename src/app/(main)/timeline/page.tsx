import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays } from "lucide-react";
import { Cover } from "@/components/media/cover";
import { ActivityHeatmap } from "@/components/charts/heatmap";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/skeleton";
import {
  WORKBENCH_TIMELINE_CATEGORIES,
  listWorkbenchTimeline,
  normalizeTimelineFilter,
  workbenchActivityHeatmap,
  type WorkbenchTimelineFilter,
} from "@/lib/workbench-timeline";
import { cn, formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "时间线" };
export const dynamic = "force-dynamic";

function buildTimelineHref(opts: {
  category?: WorkbenchTimelineFilter;
  year?: number | null;
  page?: number;
}) {
  const sp = new URLSearchParams();
  if (opts.category && opts.category !== "all") sp.set("category", opts.category);
  if (opts.year) sp.set("year", String(opts.year));
  if (opts.page && opts.page > 1) sp.set("page", String(opts.page));
  const qs = sp.toString();
  return qs ? `/timeline?${qs}` : "/timeline";
}

export default async function GlobalTimelinePage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; year?: string; page?: string }>;
}) {
  const params = await searchParams;
  const filter = normalizeTimelineFilter(params.category);
  const currentYear = new Date().getFullYear();
  const parsedYear = params.year ? Number(params.year) : null;
  const activeYear = parsedYear && Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100 ? parsedYear : null;
  const heatmapYear = activeYear ?? currentYear;
  const page = Math.max(1, Number(params.page) || 1);

  const [timeline, heatmap] = await Promise.all([
    listWorkbenchTimeline({ filter, year: activeYear, page, pageSize: 24 }),
    workbenchActivityHeatmap(heatmapYear, filter),
  ]);

  const groups = new Map<string, typeof timeline.rows>();
  for (const row of timeline.rows) {
    const list = groups.get(row.ymd) ?? [];
    list.push(row);
    groups.set(row.ymd, list);
  }

  const totalPages = Math.max(1, Math.ceil(timeline.total / timeline.pageSize));
  const workbenchTotal =
    timeline.categoryCounts.tasks +
    timeline.categoryCounts.notes +
    timeline.categoryCounts.habits +
    timeline.categoryCounts.finance +
    timeline.categoryCounts.assets +
    timeline.categoryCounts.health +
    timeline.categoryCounts.focus +
    timeline.categoryCounts.growth;
  const allTotal = workbenchTotal + timeline.categoryCounts.archive;

  return (
    <div data-section="timeline" className="fade-up space-y-9">
      <header className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">WORKBENCH · ACTIVITY</p>
          <h1 className="display mt-1.5 text-3xl leading-[1.1] sm:text-[2.5rem]">时间线</h1>
          <p className="mt-2 text-[15px] text-muted">
            全工作台待办、笔记、习惯、生活记录与兴趣档案按日汇集。
            <span className="ml-2 font-mono text-xs text-muted/75">
              {activeYear ? `${activeYear} 年 ` : ""}共 {timeline.total} 条
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/calendar"
            className="rounded-lg border border-line px-3 py-1.5 text-xs text-muted transition-colors hover:border-line-strong hover:text-ink"
          >
            人生日历
          </Link>
          <Link
            href="/stats"
            className="rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-bg hover:opacity-90"
          >
            数据统计 →
          </Link>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-1.5">
        <Link
          href={buildTimelineHref({ category: "all", year: activeYear })}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors",
            filter === "all"
              ? "border-line-strong bg-surface-2 font-medium text-ink"
              : "border-line text-muted hover:text-ink",
          )}
        >
          <span>全部</span>
          <span className="font-mono text-[11px] opacity-75">{allTotal}</span>
        </Link>
        <Link
          href={buildTimelineHref({ category: "workbench", year: activeYear })}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors",
            filter === "workbench"
              ? "border-line-strong bg-surface-2 font-medium text-ink"
              : "border-line text-muted hover:text-ink",
          )}
        >
          <span>仅工作台</span>
          <span className="font-mono text-[11px] opacity-75">{workbenchTotal}</span>
        </Link>
        {WORKBENCH_TIMELINE_CATEGORIES.map((cat) => {
          const active = filter === cat.key;
          const cnt = timeline.categoryCounts[cat.key];
          return (
            <Link
              key={cat.key}
              href={buildTimelineHref({ category: cat.key, year: activeYear })}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors",
                active
                  ? "border-line-strong bg-surface-2 font-medium text-ink"
                  : "border-line text-muted hover:text-ink",
              )}
            >
              <span className="size-1.5 rounded-full" style={{ backgroundColor: cat.accent }} />
              <span>{cat.label}</span>
              {cnt > 0 ? <span className="font-mono text-[11px] opacity-75">{cnt}</span> : null}
            </Link>
          );
        })}
      </div>

      <section className="rounded-2xl border border-line bg-surface/40 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="display text-xl sm:text-2xl">{heatmapYear} 年足迹热力图</h2>
            <span className="font-mono text-xs text-muted">
              {heatmap.length} 天活跃 · {heatmap.reduce((sum, day) => sum + day.count, 0)} 次记录
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Link
              href={buildTimelineHref({ category: filter, year: heatmapYear - 1 })}
              className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs text-muted hover:text-ink"
            >
              <ArrowLeft className="size-3" /> {heatmapYear - 1}
            </Link>
            <Link
              href={buildTimelineHref({ category: filter, year: heatmapYear + 1 })}
              className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs text-muted hover:text-ink"
            >
              {heatmapYear + 1} <ArrowRight className="size-3" />
            </Link>
            {activeYear ? (
              <Link
                href={buildTimelineHref({ category: filter, year: null })}
                className="rounded-lg border border-line px-2.5 py-1 text-xs text-muted hover:text-ink"
              >
                看全部年份
              </Link>
            ) : null}
          </div>
        </div>
        <ActivityHeatmap year={heatmapYear} data={heatmap} />
      </section>

      {timeline.rows.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="size-8" />}
          title="时间线还是空的"
          description="完成待办、发布 Memo、习惯打卡、记账、专注或记录兴趣档案后，活动会自动汇入这里。"
        />
      ) : (
        <div className="space-y-8">
          {[...groups.entries()].map(([ymd, rows]) => {
            const [y, m, d] = ymd.split("-").map(Number);
            const weekday = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][
              new Date(Date.UTC(y, m - 1, d)).getUTCDay()
            ];
            return (
              <section key={ymd} className="grid gap-4 sm:grid-cols-[112px_1fr]">
                <div className="sm:sticky sm:top-8 sm:self-start">
                  <p className="display whitespace-nowrap text-xl leading-none">
                    {m} 月 {d} 日
                  </p>
                  <p className="mt-1.5 whitespace-nowrap font-mono text-xs text-muted">
                    {y !== currentYear ? `${y} · ` : ""}
                    {weekday} · {rows.length} 条
                  </p>
                </div>

                <ol className="space-y-2 border-l border-line pl-5">
                  {rows.map((ev) => (
                    <li key={ev.id}>
                      <Link
                        href={ev.href}
                        className="group flex items-start gap-3 rounded-xl border border-line bg-surface/30 p-3 transition-colors hover:border-line-strong hover:bg-surface/60"
                      >
                        {ev.category === "archive" && ev.itemType ? (
                          <Cover
                            src={ev.coverUrl ?? null}
                            title={ev.title}
                            type={ev.itemType}
                            className="h-16 w-11 shrink-0 rounded-md"
                            sizes="44px"
                          />
                        ) : (
                          <span
                            className="mt-1.5 size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: ev.accent }}
                            aria-hidden="true"
                          />
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline" className="text-[11px]">
                              {ev.kindLabel}
                            </Badge>
                            <span className="font-mono text-xs text-muted">
                              {ev.timeLabel ? `${formatDate(ev.occurredAt)} · ${ev.timeLabel}` : ymd}
                            </span>
                            {ev.meta ? (
                              <span className="font-mono text-xs text-muted">{ev.meta}</span>
                            ) : null}
                          </div>
                          <p className="mt-1 truncate text-sm font-medium text-ink group-hover:text-[var(--accent)]">
                            {ev.title}
                          </p>
                          {ev.snippet ? (
                            <p className="mt-0.5 line-clamp-2 text-[13px] leading-relaxed text-muted">
                              {ev.snippet}
                            </p>
                          ) : null}
                        </div>

                        <ArrowUpRight className="size-3.5 shrink-0 text-muted/30 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                      </Link>
                    </li>
                  ))}
                </ol>
              </section>
            );
          })}
        </div>
      )}

      {totalPages > 1 ? (
        <div className="flex items-center justify-center gap-3 text-xs">
          {page > 1 ? (
            <Link
              href={buildTimelineHref({ category: filter, year: activeYear, page: page - 1 })}
              className="rounded-lg border border-line px-3 py-1.5 text-muted hover:text-ink"
            >
              上一页
            </Link>
          ) : null}
          <span className="font-mono text-muted">
            {page} / {totalPages}
          </span>
          {page < totalPages ? (
            <Link
              href={buildTimelineHref({ category: filter, year: activeYear, page: page + 1 })}
              className="rounded-lg border border-line px-3 py-1.5 text-muted hover:text-ink"
            >
              下一页
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
