import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, Filter } from "lucide-react";
import { Cover } from "@/components/media/cover";
import { ActivityHeatmap } from "@/components/charts/heatmap";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/skeleton";
import { listActivity } from "@/lib/activity";
import { activityHeatmap } from "@/lib/stats";
import { SECTIONS, isBookType, type SectionKey } from "@/lib/media";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "时间线" };
export const dynamic = "force-dynamic";

const KIND_LABEL: Record<string, string> = {
  watch: "观看",
  episode_watch: "看了一集",
  read_session: "阅读",
  read: "阅读",
  note: "笔记",
  status_change: "状态变更",
};

export default async function TimelinePage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string; kind?: string; page?: string }>;
}) {
  const params = await searchParams;
  const section = (params.section && params.section in SECTIONS ? params.section : undefined) as
    | SectionKey
    | undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const now = new Date();
  const [activity, heatmap] = await Promise.all([
    listActivity({ section, kind: params.kind, page, pageSize: 24 }),
    activityHeatmap(now.getFullYear()),
  ]);

  const groups = new Map<string, typeof activity.rows>();
  for (const row of activity.rows) {
    const key = new Date(row.log.occurredAt).toLocaleDateString("zh-CN", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  const totalPages = Math.max(1, Math.ceil(activity.total / activity.pageSize));

  return (
    <div data-section={section ?? "movies"} className="fade-up space-y-10">
      <header className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">ACTIVITY</p>
          <h1 className="display mt-1.5 text-3xl leading-[1.1] sm:text-[2.5rem]">时间线</h1>
          <p className="mt-2 text-[15px] text-muted">
            影视、动漫与书籍的每一次观看和阅读，按日期排在一起。
            <span className="ml-2 font-mono text-xs text-muted/75">共 {activity.total} 条</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Link
            href="/archive/timeline"
            className={`rounded-full border px-3 py-1 text-xs ${
              !section ? "border-line-strong bg-surface-2 text-ink" : "border-line text-muted hover:text-ink"
            }`}
          >
            全部
          </Link>
          {(["movies", "anime", "books"] as SectionKey[]).map((key) => (
            <Link
              key={key}
              href={`/archive/timeline?section=${key}`}
              data-section={key}
              className={`rounded-full border px-3 py-1 text-xs ${
                section === key
                  ? "border-[color-mix(in_srgb,var(--section)_40%,transparent)] bg-[color-mix(in_srgb,var(--section)_12%,transparent)] text-[var(--section)]"
                  : "border-line text-muted hover:text-ink"
              }`}
            >
              {SECTIONS[key].label}
            </Link>
          ))}
        </div>
      </header>

      <section className="rounded-2xl border border-line bg-surface/40 p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="display text-xl sm:text-2xl">{now.getFullYear()} 年活动</h2>
          <span className="font-mono text-xs text-muted">
            {heatmap.reduce((sum, day) => sum + day.count, 0)} 次
          </span>
        </div>
        <ActivityHeatmap year={now.getFullYear()} data={heatmap} />
      </section>

      {activity.rows.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="size-8" />}
          title="时间线还是空的"
          description="给影视、动漫或书籍添加一条观看/阅读记录，它会出现在这里。"
        />
      ) : (
        <div className="space-y-8">
          {[...groups.entries()].map(([date, rows]) => {
            const day = new Date(rows[0].log.occurredAt);
            const weekday = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][day.getDay()];
            return (
              <section key={date} className="grid gap-4 sm:grid-cols-[104px_1fr]">
                <div className="sm:sticky sm:top-8 sm:self-start">
                  <p className="display whitespace-nowrap text-xl leading-none">
                    {day.getMonth() + 1} 月 {day.getDate()} 日
                  </p>
                  <p className="mt-1.5 whitespace-nowrap font-mono text-xs text-muted">
                    {weekday} · {rows.length} 条
                  </p>
                </div>
              <ol className="space-y-2 border-l border-line pl-5">
                {rows.map(({ log, entry, item }) => {
                  const sectionKey = Object.values(SECTIONS).find((s) => s.types.includes(item.type))?.key ?? "movies";
                  return (
                    <li key={log.id}>
                      <Link
                        href={`/archive/${sectionKey}/${item.id}`}
                        className="group flex items-start gap-3 rounded-xl border border-line bg-surface/30 p-3 transition-colors hover:border-line-strong hover:bg-surface/60"
                      >
                        <Cover
                          src={item.coverUrl}
                          title={item.title}
                          type={item.type}
                          className="h-16 w-11 shrink-0 rounded-md"
                          sizes="44px"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline" className="text-[11px]">
                              {KIND_LABEL[log.kind] ?? log.kind}
                            </Badge>
                            <span className="font-mono text-xs text-muted">{formatDate(log.occurredAt)}</span>
                            {log.durationMin ? (
                              <span className="font-mono text-xs text-muted">{log.durationMin} 分钟</span>
                            ) : null}
                            {log.progressTo ? (
                              <span className="font-mono text-xs text-muted">
                                → {log.progressTo}
                                {isBookType(item.type) ? " 页" : " 集"}
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-1 truncate text-sm font-medium group-hover:text-[var(--section)]">
                            {item.title}
                          </p>
                          {log.content ? (
                            <p className="mt-0.5 line-clamp-2 text-[13px] leading-relaxed text-muted">{log.content}</p>
                          ) : null}
                        </div>
                        <ArrowUpRight className="size-3.5 shrink-0 text-muted/30 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                      </Link>
                    </li>
                  );
                })}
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
              href={`/archive/timeline?${new URLSearchParams({ ...(section ? { section } : {}), page: String(page - 1) }).toString()}`}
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
              href={`/archive/timeline?${new URLSearchParams({ ...(section ? { section } : {}), page: String(page + 1) }).toString()}`}
              className="rounded-lg border border-line px-3 py-1.5 text-muted hover:text-ink"
            >
              下一页
            </Link>
          ) : null}
        </div>
      ) : null}

      <p className="flex items-center gap-1.5 text-xs text-muted/75">
        <Filter className="size-3" />
        游戏板块不产生时间线，仅维护累计时长与状态。
        <Link href="/archive/games" className="underline underline-offset-2 hover:text-ink">
          去看游戏库
        </Link>
      </p>
      <span className="hidden">{activity.total}</span>
    </div>
  );
}
