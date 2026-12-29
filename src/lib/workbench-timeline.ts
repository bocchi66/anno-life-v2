import { and, count, desc, eq, gte, inArray, isNotNull, lt, lte, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type { MediaType } from "@/db/schema";
import { TYPE_META, entryDetailHref, sectionOf } from "@/lib/media";
import { getOrLoadPageSnapshot } from "@/lib/perf-cache";
import { toDateOnly } from "@/lib/utils";

export const APP_TZ = /^[A-Za-z0-9_/+-]+$/.test(process.env.TZ?.trim() ?? "")
  ? process.env.TZ!.trim()
  : "Asia/Shanghai";

const TZ_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export type WorkbenchTimelineCategory =
  | "tasks"
  | "notes"
  | "habits"
  | "finance"
  | "assets"
  | "health"
  | "focus"
  | "growth"
  | "archive";

export type WorkbenchTimelineFilter = "all" | "workbench" | WorkbenchTimelineCategory;

export const WORKBENCH_TIMELINE_CATEGORIES: ReadonlyArray<{
  key: WorkbenchTimelineCategory;
  label: string;
  accent: string;
}> = [
  { key: "tasks", label: "待办", accent: "#007AFF" },
  { key: "notes", label: "笔记", accent: "#FF9500" },
  { key: "habits", label: "习惯", accent: "#34C759" },
  { key: "finance", label: "财务", accent: "#10B981" },
  { key: "assets", label: "物品", accent: "#5856D6" },
  { key: "health", label: "健康", accent: "#FF2D55" },
  { key: "focus", label: "专注", accent: "#AF52DE" },
  { key: "growth", label: "成长", accent: "#0EA5E9" },
  { key: "archive", label: "兴趣档案", accent: "#EC4899" },
];

export const WORKBENCH_TIMELINE_CATEGORY_MAP = Object.fromEntries(
  WORKBENCH_TIMELINE_CATEGORIES.map((c) => [c.key, c]),
) as Record<
  WorkbenchTimelineCategory,
  { key: WorkbenchTimelineCategory; label: string; accent: string }
>;

export interface WorkbenchTimelineEvent {
  id: string;
  category: WorkbenchTimelineCategory;
  kindLabel: string;
  title: string;
  subtitle?: string | null;
  snippet?: string | null;
  occurredAt: string;
  ymd: string;
  timeLabel?: string | null;
  href: string;
  meta?: string | null;
  coverUrl?: string | null;
  itemType?: MediaType | null;
  accent: string;
}

export interface WorkbenchTimelineResult {
  rows: WorkbenchTimelineEvent[];
  total: number;
  page: number;
  pageSize: number;
  categoryCounts: Record<WorkbenchTimelineCategory, number>;
}

const ARCHIVE_KIND_LABEL: Record<string, string> = {
  watch: "观看",
  episode_watch: "看了一集",
  read_session: "阅读",
  read: "阅读",
  note: "档案笔记",
  status_change: "状态变更",
};

const REVIEW_PERIOD_LABEL: Record<string, string> = {
  weekly: "周度复盘",
  monthly: "月度复盘",
  quarterly: "季度复盘",
  yearly: "年度复盘",
};

export function zonedMidnightUtc(year: number, month1Based: number, day: number, tz = APP_TZ): Date {
  const targetUtcMs = Date.UTC(year, month1Based - 1, day, 0, 0, 0);
  try {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    const measureOffset = (utcMs: number) => {
      const parts = fmt.formatToParts(new Date(utcMs));
      const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
      const hr = get("hour") === 24 ? 0 : get("hour");
      const wallMs = Date.UTC(
        get("year"),
        get("month") - 1,
        get("day"),
        hr,
        get("minute"),
        get("second"),
      );
      return wallMs - utcMs;
    };
    const guess1 = targetUtcMs - measureOffset(targetUtcMs);
    return new Date(targetUtcMs - measureOffset(guess1));
  } catch {
    return new Date(targetUtcMs);
  }
}

export function tzYearBounds(year: number) {
  return {
    startDate: `${year}-01-01`,
    endDate: `${year}-12-31`,
    startUtc: zonedMidnightUtc(year, 1, 1),
    endUtc: zonedMidnightUtc(year + 1, 1, 1),
  };
}

function formatInTz(dateInput: Date | string | null | undefined): {
  ymd: string;
  hm: string;
  iso: string;
} | null {
  if (!dateInput) return null;
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return null;

  const parts = TZ_FORMATTER.formatToParts(d);
  let year = "";
  let month = "";
  let day = "";
  let hour = "00";
  let minute = "00";
  for (const p of parts) {
    if (p.type === "year") year = p.value;
    else if (p.type === "month") month = p.value;
    else if (p.type === "day") day = p.value;
    else if (p.type === "hour") hour = p.value === "24" ? "00" : p.value;
    else if (p.type === "minute") minute = p.value;
  }
  if (!year || !month || !day) return null;
  return { ymd: `${year}-${month}-${day}`, hm: `${hour}:${minute}`, iso: d.toISOString() };
}

function noonIsoForYmd(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return new Date().toISOString();
  return new Date(zonedMidnightUtc(y, m, d).getTime() + 12 * 3600_000).toISOString();
}

function formatYuanFromCents(cents: number): string {
  return (Math.abs(cents) / 100).toFixed(2).replace(/\.00$/, "");
}

function summarizeText(raw: string | null | undefined, maxLen = 110): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}

function memoTitleAndSnippet(content: string): { title: string; snippet: string | null } {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const first = lines[0] ?? "空白 Memo";
  const title = first.length > 64 ? `${first.slice(0, 64)}…` : first;
  const rest = lines.slice(1).join(" ");
  const snippet = rest ? summarizeText(rest, 110) : null;
  return { title, snippet };
}

function includesCategory(
  filter: WorkbenchTimelineFilter,
  cat: WorkbenchTimelineCategory,
): boolean {
  if (filter === "all") return true;
  if (filter === "workbench") return cat !== "archive";
  return filter === cat;
}

export function normalizeTimelineFilter(raw?: string | null): WorkbenchTimelineFilter {
  if (!raw || raw === "all") return "all";
  if (raw === "workbench") return "workbench";
  if (raw in WORKBENCH_TIMELINE_CATEGORY_MAP) return raw as WorkbenchTimelineCategory;
  return "all";
}

export async function workbenchActivityHeatmap(
  year: number,
  filter: WorkbenchTimelineFilter = "all",
  dbArg?: DB,
): Promise<Array<{ date: string; count: number; minutes: number }>> {
  const db = dbArg ?? (await getDb());
  const load = async () => {
  const { startDate, endDate, startUtc, endUtc } = tzYearBounds(year);

  const tasksEnabled = includesCategory(filter, "tasks");
  const notesEnabled = includesCategory(filter, "notes");
  const habitsEnabled = includesCategory(filter, "habits");
  const financeEnabled = includesCategory(filter, "finance");
  const assetsEnabled = includesCategory(filter, "assets");
  const healthEnabled = includesCategory(filter, "health");
  const focusEnabled = includesCategory(filter, "focus");
  const growthEnabled = includesCategory(filter, "growth");
  const archiveEnabled = includesCategory(filter, "archive");

  const empty = Promise.resolve([] as Array<{ date: string; count: number; minutes?: number }>);

  const [
    taskDays,
    memoDays,
    docDays,
    habitDays,
    financeDays,
    assetDays,
    workoutDays,
    metricDays,
    focusDays,
    goalDays,
    projectDays,
    reviewDays,
    archiveDays,
  ] = await Promise.all([
    tasksEnabled
      ? db
          .select({
            date: sql<string>`to_char(${schema.tasks.completedAt} AT TIME ZONE ${APP_TZ}, 'YYYY-MM-DD')`,
            count: count(),
          })
          .from(schema.tasks)
          .where(
            and(
              eq(schema.tasks.status, "done"),
              isNotNull(schema.tasks.completedAt),
              gte(schema.tasks.completedAt, startUtc),
              lt(schema.tasks.completedAt, endUtc),
            ),
          )
          .groupBy(sql`1`)
      : empty,

    notesEnabled
      ? db
          .select({
            date: sql<string>`to_char(${schema.memos.createdAt} AT TIME ZONE ${APP_TZ}, 'YYYY-MM-DD')`,
            count: count(),
          })
          .from(schema.memos)
          .where(
            and(
              eq(schema.memos.archived, false),
              gte(schema.memos.createdAt, startUtc),
              lt(schema.memos.createdAt, endUtc),
            ),
          )
          .groupBy(sql`1`)
      : empty,

    notesEnabled
      ? db
          .select({
            date: sql<string>`to_char(${schema.documents.updatedAt} AT TIME ZONE ${APP_TZ}, 'YYYY-MM-DD')`,
            count: count(),
          })
          .from(schema.documents)
          .where(
            and(
              eq(schema.documents.archived, false),
              gte(schema.documents.updatedAt, startUtc),
              lt(schema.documents.updatedAt, endUtc),
            ),
          )
          .groupBy(sql`1`)
      : empty,

    habitsEnabled
      ? db
          .select({
            date: sql<string>`${schema.habitLogs.logDate}::text`,
            count: sql<number>`coalesce(sum(${schema.habitLogs.count}), 0)::int`,
          })
          .from(schema.habitLogs)
          .where(and(gte(schema.habitLogs.logDate, startDate), lte(schema.habitLogs.logDate, endDate)))
          .groupBy(schema.habitLogs.logDate)
      : empty,

    financeEnabled
      ? db
          .select({
            date: sql<string>`${schema.financeTransactions.occurredOn}::text`,
            count: count(),
          })
          .from(schema.financeTransactions)
          .where(
            and(
              gte(schema.financeTransactions.occurredOn, startDate),
              lte(schema.financeTransactions.occurredOn, endDate),
            ),
          )
          .groupBy(schema.financeTransactions.occurredOn)
      : empty,

    assetsEnabled
      ? db
          .select({
            date: sql<string>`${schema.assets.purchaseDate}::text`,
            count: count(),
          })
          .from(schema.assets)
          .where(and(gte(schema.assets.purchaseDate, startDate), lte(schema.assets.purchaseDate, endDate)))
          .groupBy(schema.assets.purchaseDate)
      : empty,

    healthEnabled
      ? db
          .select({
            date: sql<string>`${schema.workoutLogs.workoutDate}::text`,
            count: count(),
            minutes: sql<number>`coalesce(sum(${schema.workoutLogs.durationMin}), 0)::int`,
          })
          .from(schema.workoutLogs)
          .where(
            and(
              gte(schema.workoutLogs.workoutDate, startDate),
              lte(schema.workoutLogs.workoutDate, endDate),
            ),
          )
          .groupBy(schema.workoutLogs.workoutDate)
      : empty,

    healthEnabled
      ? db
          .select({
            date: sql<string>`${schema.bodyMetrics.recordedOn}::text`,
            count: count(),
          })
          .from(schema.bodyMetrics)
          .where(
            and(
              gte(schema.bodyMetrics.recordedOn, startDate),
              lte(schema.bodyMetrics.recordedOn, endDate),
            ),
          )
          .groupBy(schema.bodyMetrics.recordedOn)
      : empty,

    focusEnabled
      ? db
          .select({
            date: sql<string>`to_char(${schema.focusSessions.endedAt} AT TIME ZONE ${APP_TZ}, 'YYYY-MM-DD')`,
            count: count(),
            minutes: sql<number>`coalesce(sum(${schema.focusSessions.durationMin}), 0)::int`,
          })
          .from(schema.focusSessions)
          .where(
            and(
              eq(schema.focusSessions.status, "completed"),
              gte(schema.focusSessions.endedAt, startUtc),
              lt(schema.focusSessions.endedAt, endUtc),
            ),
          )
          .groupBy(sql`1`)
      : empty,

    growthEnabled
      ? db
          .select({
            date: sql<string>`to_char(${schema.goals.completedAt} AT TIME ZONE ${APP_TZ}, 'YYYY-MM-DD')`,
            count: count(),
          })
          .from(schema.goals)
          .where(
            and(
              isNotNull(schema.goals.completedAt),
              gte(schema.goals.completedAt, startUtc),
              lt(schema.goals.completedAt, endUtc),
            ),
          )
          .groupBy(sql`1`)
      : empty,

    growthEnabled
      ? db
          .select({
            date: sql<string>`to_char(${schema.projects.completedAt} AT TIME ZONE ${APP_TZ}, 'YYYY-MM-DD')`,
            count: count(),
          })
          .from(schema.projects)
          .where(
            and(
              isNotNull(schema.projects.completedAt),
              gte(schema.projects.completedAt, startUtc),
              lt(schema.projects.completedAt, endUtc),
            ),
          )
          .groupBy(sql`1`)
      : empty,

    growthEnabled
      ? db
          .select({
            date: sql<string>`${schema.periodicReviews.startDate}::text`,
            count: count(),
          })
          .from(schema.periodicReviews)
          .where(
            and(
              gte(schema.periodicReviews.startDate, startDate),
              lte(schema.periodicReviews.startDate, endDate),
            ),
          )
          .groupBy(schema.periodicReviews.startDate)
      : empty,

    archiveEnabled
      ? db
          .select({
            date: sql<string>`to_char(${schema.logs.occurredAt} AT TIME ZONE ${APP_TZ}, 'YYYY-MM-DD')`,
            count: count(),
            minutes: sql<number>`coalesce(sum(${schema.logs.durationMin}), 0)::int`,
          })
          .from(schema.logs)
          .where(and(gte(schema.logs.occurredAt, startUtc), lt(schema.logs.occurredAt, endUtc)))
          .groupBy(sql`1`)
      : empty,
  ]);

  const merged = new Map<string, { count: number; minutes: number }>();
  const addRows = (rows: Array<{ date: string; count: number | string; minutes?: number | string }>) => {
    for (const row of rows) {
      const date = toDateOnly(row.date);
      if (!date) continue;
      const prev = merged.get(date) ?? { count: 0, minutes: 0 };
      prev.count += Number(row.count) || 0;
      prev.minutes += Number(row.minutes) || 0;
      merged.set(date, prev);
    }
  };

  addRows(taskDays);
  addRows(memoDays);
  addRows(docDays);
  addRows(habitDays);
  addRows(financeDays);
  addRows(assetDays);
  addRows(workoutDays);
  addRows(metricDays);
  addRows(focusDays);
  addRows(goalDays);
  addRows(projectDays);
  addRows(reviewDays);
  addRows(archiveDays);

  return [...merged.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, info]) => ({ date, count: info.count, minutes: info.minutes }));
  };

  if (!dbArg) {
    return getOrLoadPageSnapshot(db, `workbench-heatmap:${year}:${filter}`, 30_000, load, true);
  }
  return load();
}

export async function listWorkbenchTimeline(
  opts: {
    filter?: WorkbenchTimelineFilter;
    year?: number | null;
    page?: number;
    pageSize?: number;
  } = {},
  dbArg?: DB,
): Promise<WorkbenchTimelineResult> {
  const db = dbArg ?? (await getDb());
  const filter = opts.filter ?? "all";
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, opts.pageSize ?? 24));
  const load = async (): Promise<WorkbenchTimelineResult> => {
  const limitPerSource = Math.min(page * pageSize, 600);
  const bounds = opts.year ? tzYearBounds(opts.year) : null;

  const taskWhere = and(
    eq(schema.tasks.status, "done"),
    isNotNull(schema.tasks.completedAt),
    bounds
      ? and(gte(schema.tasks.completedAt, bounds.startUtc), lt(schema.tasks.completedAt, bounds.endUtc))
      : undefined,
  );
  const memoWhere = and(
    eq(schema.memos.archived, false),
    bounds
      ? and(gte(schema.memos.createdAt, bounds.startUtc), lt(schema.memos.createdAt, bounds.endUtc))
      : undefined,
  );
  const docWhere = and(
    eq(schema.documents.archived, false),
    bounds
      ? and(gte(schema.documents.updatedAt, bounds.startUtc), lt(schema.documents.updatedAt, bounds.endUtc))
      : undefined,
  );
  const habitWhere = bounds
    ? and(gte(schema.habitLogs.logDate, bounds.startDate), lte(schema.habitLogs.logDate, bounds.endDate))
    : undefined;
  const financeWhere = bounds
    ? and(
        gte(schema.financeTransactions.occurredOn, bounds.startDate),
        lte(schema.financeTransactions.occurredOn, bounds.endDate),
      )
    : undefined;
  const assetWhere = bounds
    ? and(gte(schema.assets.purchaseDate, bounds.startDate), lte(schema.assets.purchaseDate, bounds.endDate))
    : undefined;
  const workoutWhere = bounds
    ? and(
        gte(schema.workoutLogs.workoutDate, bounds.startDate),
        lte(schema.workoutLogs.workoutDate, bounds.endDate),
      )
    : undefined;
  const metricWhere = bounds
    ? and(
        gte(schema.bodyMetrics.recordedOn, bounds.startDate),
        lte(schema.bodyMetrics.recordedOn, bounds.endDate),
      )
    : undefined;
  const focusWhere = and(
    eq(schema.focusSessions.status, "completed"),
    bounds
      ? and(gte(schema.focusSessions.endedAt, bounds.startUtc), lt(schema.focusSessions.endedAt, bounds.endUtc))
      : undefined,
  );
  const goalWhere = and(
    isNotNull(schema.goals.completedAt),
    bounds
      ? and(gte(schema.goals.completedAt, bounds.startUtc), lt(schema.goals.completedAt, bounds.endUtc))
      : undefined,
  );
  const projectWhere = and(
    isNotNull(schema.projects.completedAt),
    bounds
      ? and(gte(schema.projects.completedAt, bounds.startUtc), lt(schema.projects.completedAt, bounds.endUtc))
      : undefined,
  );
  const reviewWhere = bounds
    ? and(
        gte(schema.periodicReviews.startDate, bounds.startDate),
        lte(schema.periodicReviews.startDate, bounds.endDate),
      )
    : undefined;
  const archiveWhere = bounds
    ? and(gte(schema.logs.occurredAt, bounds.startUtc), lt(schema.logs.occurredAt, bounds.endUtc))
    : undefined;

  const [
    taskCount,
    memoCount,
    docCount,
    habitCount,
    financeCount,
    assetCount,
    workoutCount,
    metricCount,
    focusCount,
    goalCount,
    projectCount,
    reviewCount,
    archiveCount,
  ] = await Promise.all([
    db.select({ value: count() }).from(schema.tasks).where(taskWhere).then((r) => Number(r[0]?.value ?? 0)),
    db.select({ value: count() }).from(schema.memos).where(memoWhere).then((r) => Number(r[0]?.value ?? 0)),
    db.select({ value: count() }).from(schema.documents).where(docWhere).then((r) => Number(r[0]?.value ?? 0)),
    db.select({ value: count() }).from(schema.habitLogs).where(habitWhere).then((r) => Number(r[0]?.value ?? 0)),
    db
      .select({ value: count() })
      .from(schema.financeTransactions)
      .where(financeWhere)
      .then((r) => Number(r[0]?.value ?? 0)),
    db.select({ value: count() }).from(schema.assets).where(assetWhere).then((r) => Number(r[0]?.value ?? 0)),
    db.select({ value: count() }).from(schema.workoutLogs).where(workoutWhere).then((r) => Number(r[0]?.value ?? 0)),
    db.select({ value: count() }).from(schema.bodyMetrics).where(metricWhere).then((r) => Number(r[0]?.value ?? 0)),
    db.select({ value: count() }).from(schema.focusSessions).where(focusWhere).then((r) => Number(r[0]?.value ?? 0)),
    db.select({ value: count() }).from(schema.goals).where(goalWhere).then((r) => Number(r[0]?.value ?? 0)),
    db.select({ value: count() }).from(schema.projects).where(projectWhere).then((r) => Number(r[0]?.value ?? 0)),
    db
      .select({ value: count() })
      .from(schema.periodicReviews)
      .where(reviewWhere)
      .then((r) => Number(r[0]?.value ?? 0)),
    db.select({ value: count() }).from(schema.logs).where(archiveWhere).then((r) => Number(r[0]?.value ?? 0)),
  ]);

  const categoryCounts: Record<WorkbenchTimelineCategory, number> = {
    tasks: taskCount,
    notes: memoCount + docCount,
    habits: habitCount,
    finance: financeCount,
    assets: assetCount,
    health: workoutCount + metricCount,
    focus: focusCount,
    growth: goalCount + projectCount + reviewCount,
    archive: archiveCount,
  };

  const total = (Object.keys(categoryCounts) as WorkbenchTimelineCategory[]).reduce(
    (sum, cat) => (includesCategory(filter, cat) ? sum + categoryCounts[cat] : sum),
    0,
  );

  if (total === 0) {
    return { rows: [], total: 0, page, pageSize, categoryCounts };
  }

  const [
    taskRows,
    memoRows,
    docRows,
    habitRows,
    financeRows,
    assetRows,
    workoutRows,
    metricRows,
    focusRows,
    goalRows,
    projectRows,
    reviewRows,
    archiveRows,
  ] = await Promise.all([
    includesCategory(filter, "tasks") && taskCount > 0
      ? db
          .select({
            id: schema.tasks.id,
            title: schema.tasks.title,
            description: schema.tasks.description,
            priority: schema.tasks.priority,
            completedAt: schema.tasks.completedAt,
          })
          .from(schema.tasks)
          .where(taskWhere)
          .orderBy(desc(schema.tasks.completedAt))
          .limit(limitPerSource)
      : Promise.resolve([]),

    includesCategory(filter, "notes") && memoCount > 0
      ? db
          .select({
            id: schema.memos.id,
            content: schema.memos.content,
            tags: schema.memos.tags,
            createdAt: schema.memos.createdAt,
          })
          .from(schema.memos)
          .where(memoWhere)
          .orderBy(desc(schema.memos.createdAt))
          .limit(limitPerSource)
      : Promise.resolve([]),

    includesCategory(filter, "notes") && docCount > 0
      ? db
          .select({
            id: schema.documents.id,
            title: schema.documents.title,
            category: schema.documents.category,
            content: schema.documents.content,
            updatedAt: schema.documents.updatedAt,
          })
          .from(schema.documents)
          .where(docWhere)
          .orderBy(desc(schema.documents.updatedAt))
          .limit(limitPerSource)
      : Promise.resolve([]),

    includesCategory(filter, "habits") && habitCount > 0
      ? db
          .select({
            id: schema.habitLogs.id,
            logDate: schema.habitLogs.logDate,
            count: schema.habitLogs.count,
            note: schema.habitLogs.note,
            createdAt: schema.habitLogs.createdAt,
            habitTitle: schema.habits.title,
            habitUnit: schema.habits.unit,
          })
          .from(schema.habitLogs)
          .innerJoin(schema.habits, eq(schema.habits.id, schema.habitLogs.habitId))
          .where(habitWhere)
          .orderBy(desc(schema.habitLogs.logDate), desc(schema.habitLogs.createdAt))
          .limit(limitPerSource)
      : Promise.resolve([]),

    includesCategory(filter, "finance") && financeCount > 0
      ? db
          .select({
            id: schema.financeTransactions.id,
            txType: schema.financeTransactions.txType,
            amountCents: schema.financeTransactions.amountCents,
            category: schema.financeTransactions.category,
            counterparty: schema.financeTransactions.counterparty,
            note: schema.financeTransactions.note,
            occurredOn: schema.financeTransactions.occurredOn,
            occurredAt: schema.financeTransactions.occurredAt,
          })
          .from(schema.financeTransactions)
          .where(financeWhere)
          .orderBy(desc(schema.financeTransactions.occurredOn), desc(schema.financeTransactions.occurredAt))
          .limit(limitPerSource)
      : Promise.resolve([]),

    includesCategory(filter, "assets") && assetCount > 0
      ? db
          .select({
            id: schema.assets.id,
            name: schema.assets.name,
            category: schema.assets.category,
            brand: schema.assets.brand,
            purchasePriceCents: schema.assets.purchasePriceCents,
            purchaseDate: schema.assets.purchaseDate,
            createdAt: schema.assets.createdAt,
          })
          .from(schema.assets)
          .where(assetWhere)
          .orderBy(desc(schema.assets.purchaseDate), desc(schema.assets.createdAt))
          .limit(limitPerSource)
      : Promise.resolve([]),

    includesCategory(filter, "health") && workoutCount > 0
      ? db
          .select({
            id: schema.workoutLogs.id,
            workoutDate: schema.workoutLogs.workoutDate,
            title: schema.workoutLogs.title,
            durationMin: schema.workoutLogs.durationMin,
            calories: schema.workoutLogs.calories,
            note: schema.workoutLogs.note,
            createdAt: schema.workoutLogs.createdAt,
          })
          .from(schema.workoutLogs)
          .where(workoutWhere)
          .orderBy(desc(schema.workoutLogs.workoutDate), desc(schema.workoutLogs.createdAt))
          .limit(limitPerSource)
      : Promise.resolve([]),

    includesCategory(filter, "health") && metricCount > 0
      ? db
          .select({
            id: schema.bodyMetrics.id,
            recordedOn: schema.bodyMetrics.recordedOn,
            weightKg: schema.bodyMetrics.weightKg,
            sleepHours: schema.bodyMetrics.sleepHours,
            steps: schema.bodyMetrics.steps,
            note: schema.bodyMetrics.note,
            createdAt: schema.bodyMetrics.createdAt,
          })
          .from(schema.bodyMetrics)
          .where(metricWhere)
          .orderBy(desc(schema.bodyMetrics.recordedOn))
          .limit(limitPerSource)
      : Promise.resolve([]),

    includesCategory(filter, "focus") && focusCount > 0
      ? db
          .select({
            id: schema.focusSessions.id,
            title: schema.focusSessions.title,
            durationMin: schema.focusSessions.durationMin,
            coinsEarned: schema.focusSessions.coinsEarned,
            endedAt: schema.focusSessions.endedAt,
            note: schema.focusSessions.note,
          })
          .from(schema.focusSessions)
          .where(focusWhere)
          .orderBy(desc(schema.focusSessions.endedAt))
          .limit(limitPerSource)
      : Promise.resolve([]),

    includesCategory(filter, "growth") && goalCount > 0
      ? db
          .select({
            id: schema.goals.id,
            title: schema.goals.title,
            timeframe: schema.goals.timeframe,
            completedAt: schema.goals.completedAt,
          })
          .from(schema.goals)
          .where(goalWhere)
          .orderBy(desc(schema.goals.completedAt))
          .limit(limitPerSource)
      : Promise.resolve([]),

    includesCategory(filter, "growth") && projectCount > 0
      ? db
          .select({
            id: schema.projects.id,
            title: schema.projects.title,
            description: schema.projects.description,
            completedAt: schema.projects.completedAt,
          })
          .from(schema.projects)
          .where(projectWhere)
          .orderBy(desc(schema.projects.completedAt))
          .limit(limitPerSource)
      : Promise.resolve([]),

    includesCategory(filter, "growth") && reviewCount > 0
      ? db
          .select({
            id: schema.periodicReviews.id,
            periodType: schema.periodicReviews.periodType,
            periodKey: schema.periodicReviews.periodKey,
            title: schema.periodicReviews.title,
            startDate: schema.periodicReviews.startDate,
            highlights: schema.periodicReviews.highlights,
            rating: schema.periodicReviews.rating,
          })
          .from(schema.periodicReviews)
          .where(reviewWhere)
          .orderBy(desc(schema.periodicReviews.startDate))
          .limit(limitPerSource)
      : Promise.resolve([]),

    includesCategory(filter, "archive") && archiveCount > 0
      ? db
          .select({
            log: schema.logs,
            itemId: schema.items.id,
            itemTitle: schema.items.title,
            itemType: schema.items.type,
            itemCoverUrl: schema.items.coverUrl,
          })
          .from(schema.logs)
          .innerJoin(schema.entries, eq(schema.entries.id, schema.logs.entryId))
          .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
          .where(archiveWhere)
          .orderBy(desc(schema.logs.occurredAt))
          .limit(limitPerSource)
      : Promise.resolve([]),
  ]);

  const events: WorkbenchTimelineEvent[] = [];

  for (const t of taskRows) {
    const tz = formatInTz(t.completedAt);
    if (!tz) continue;
    events.push({
      id: `task-${t.id}`,
      category: "tasks",
      kindLabel: "完成待办",
      title: t.title,
      snippet: summarizeText(t.description),
      occurredAt: tz.iso,
      ymd: tz.ymd,
      timeLabel: tz.hm,
      href: "/tasks",
      meta: t.priority.toUpperCase(),
      accent: WORKBENCH_TIMELINE_CATEGORY_MAP.tasks.accent,
    });
  }

  for (const m of memoRows) {
    const tz = formatInTz(m.createdAt);
    if (!tz) continue;
    const { title, snippet } = memoTitleAndSnippet(m.content);
    events.push({
      id: `memo-${m.id}`,
      category: "notes",
      kindLabel: "Memo 闪念",
      title,
      snippet,
      occurredAt: tz.iso,
      ymd: tz.ymd,
      timeLabel: tz.hm,
      href: "/memos",
      meta: m.tags.length ? m.tags.slice(0, 3).map((tag) => `#${tag}`).join(" ") : null,
      accent: WORKBENCH_TIMELINE_CATEGORY_MAP.notes.accent,
    });
  }

  for (const d of docRows) {
    const tz = formatInTz(d.updatedAt);
    if (!tz) continue;
    events.push({
      id: `doc-${d.id}`,
      category: "notes",
      kindLabel: `长文档 · ${d.category}`,
      title: d.title,
      snippet: summarizeText(d.content),
      occurredAt: tz.iso,
      ymd: tz.ymd,
      timeLabel: tz.hm,
      href: `/memos/docs/${d.id}`,
      accent: WORKBENCH_TIMELINE_CATEGORY_MAP.notes.accent,
    });
  }

  for (const h of habitRows) {
    const ymd = toDateOnly(h.logDate);
    if (!ymd) continue;
    const tzCreated = formatInTz(h.createdAt);
    const iso = tzCreated && tzCreated.ymd === ymd ? tzCreated.iso : noonIsoForYmd(ymd);
    events.push({
      id: `habit-${h.id}`,
      category: "habits",
      kindLabel: "习惯打卡",
      title: h.habitTitle,
      snippet: summarizeText(h.note),
      occurredAt: iso,
      ymd,
      timeLabel: tzCreated && tzCreated.ymd === ymd ? tzCreated.hm : null,
      href: "/habits",
      meta: `+${h.count}${h.habitUnit ? ` ${h.habitUnit}` : " 次"}`,
      accent: WORKBENCH_TIMELINE_CATEGORY_MAP.habits.accent,
    });
  }

  for (const f of financeRows) {
    const ymd = toDateOnly(f.occurredOn);
    if (!ymd) continue;
    const tzOccurred = formatInTz(f.occurredAt);
    const iso = tzOccurred && tzOccurred.ymd === ymd ? tzOccurred.iso : noonIsoForYmd(ymd);
    const sign = f.txType === "income" ? "+" : f.txType === "expense" ? "-" : "";
    const kindLabel =
      f.txType === "income" ? "收入记账" : f.txType === "expense" ? "支出记账" : "资金划转";
    events.push({
      id: `finance-${f.id}`,
      category: "finance",
      kindLabel,
      title: f.counterparty ? `${f.category} · ${f.counterparty}` : f.category,
      snippet: summarizeText(f.note),
      occurredAt: iso,
      ymd,
      timeLabel: tzOccurred && tzOccurred.ymd === ymd ? tzOccurred.hm : null,
      href: "/finance",
      meta: `${sign}¥${formatYuanFromCents(f.amountCents)}`,
      accent: WORKBENCH_TIMELINE_CATEGORY_MAP.finance.accent,
    });
  }

  for (const a of assetRows) {
    const ymd = toDateOnly(a.purchaseDate);
    if (!ymd) continue;
    events.push({
      id: `asset-${a.id}`,
      category: "assets",
      kindLabel: `添置物品 · ${a.category}`,
      title: a.brand ? `${a.brand} ${a.name}` : a.name,
      occurredAt: noonIsoForYmd(ymd),
      ymd,
      href: "/assets",
      meta: `¥${formatYuanFromCents(a.purchasePriceCents)}`,
      accent: WORKBENCH_TIMELINE_CATEGORY_MAP.assets.accent,
    });
  }

  for (const w of workoutRows) {
    const ymd = toDateOnly(w.workoutDate);
    if (!ymd) continue;
    events.push({
      id: `workout-${w.id}`,
      category: "health",
      kindLabel: "运动训练",
      title: w.title,
      snippet: summarizeText(w.note),
      occurredAt: noonIsoForYmd(ymd),
      ymd,
      href: "/health",
      meta: `${w.durationMin} 分钟${w.calories ? ` · ${w.calories} kcal` : ""}`,
      accent: WORKBENCH_TIMELINE_CATEGORY_MAP.health.accent,
    });
  }

  for (const m of metricRows) {
    const ymd = toDateOnly(m.recordedOn);
    if (!ymd) continue;
    const parts: string[] = [];
    if (m.weightKg) parts.push(`${m.weightKg} kg`);
    if (m.sleepHours) parts.push(`睡眠 ${m.sleepHours}h`);
    if (m.steps) parts.push(`${m.steps} 步`);
    events.push({
      id: `metric-${m.id}`,
      category: "health",
      kindLabel: "身体指标",
      title: parts.length ? parts.join(" · ") : "身体记录",
      snippet: summarizeText(m.note),
      occurredAt: noonIsoForYmd(ymd),
      ymd,
      href: "/health",
      accent: WORKBENCH_TIMELINE_CATEGORY_MAP.health.accent,
    });
  }

  for (const s of focusRows) {
    const tz = formatInTz(s.endedAt);
    if (!tz) continue;
    events.push({
      id: `focus-${s.id}`,
      category: "focus",
      kindLabel: "专注番茄",
      title: s.title,
      snippet: summarizeText(s.note),
      occurredAt: tz.iso,
      ymd: tz.ymd,
      timeLabel: tz.hm,
      href: "/focus",
      meta: `${s.durationMin} 分钟${s.coinsEarned ? ` · +${s.coinsEarned} 金币` : ""}`,
      accent: WORKBENCH_TIMELINE_CATEGORY_MAP.focus.accent,
    });
  }

  for (const g of goalRows) {
    const tz = formatInTz(g.completedAt);
    if (!tz) continue;
    events.push({
      id: `goal-${g.id}`,
      category: "growth",
      kindLabel: "达成目标",
      title: g.title,
      occurredAt: tz.iso,
      ymd: tz.ymd,
      timeLabel: tz.hm,
      href: "/goals",
      meta: g.timeframe ?? null,
      accent: WORKBENCH_TIMELINE_CATEGORY_MAP.growth.accent,
    });
  }

  for (const p of projectRows) {
    const tz = formatInTz(p.completedAt);
    if (!tz) continue;
    events.push({
      id: `project-${p.id}`,
      category: "growth",
      kindLabel: "完成项目",
      title: p.title,
      snippet: summarizeText(p.description),
      occurredAt: tz.iso,
      ymd: tz.ymd,
      timeLabel: tz.hm,
      href: `/projects/${p.id}`,
      accent: WORKBENCH_TIMELINE_CATEGORY_MAP.growth.accent,
    });
  }

  for (const r of reviewRows) {
    const ymd = toDateOnly(r.startDate);
    if (!ymd) continue;
    events.push({
      id: `review-${r.id}`,
      category: "growth",
      kindLabel: REVIEW_PERIOD_LABEL[r.periodType] ?? "周期复盘",
      title: r.title,
      snippet: summarizeText(r.highlights),
      occurredAt: noonIsoForYmd(ymd),
      ymd,
      href: `/reviews/${r.id}`,
      meta: r.rating ? `${r.rating} ★` : r.periodKey,
      accent: WORKBENCH_TIMELINE_CATEGORY_MAP.growth.accent,
    });
  }

  for (const row of archiveRows) {
    const tz = formatInTz(row.log.occurredAt);
    if (!tz) continue;
    const typeMeta = TYPE_META[row.itemType];
    const progressUnit = typeMeta?.section === "books" ? "页" : "集";
    const metaParts: string[] = [];
    if (row.log.durationMin) metaParts.push(`${row.log.durationMin} 分钟`);
    if (row.log.progressTo) metaParts.push(`→ ${row.log.progressTo} ${progressUnit}`);
    events.push({
      id: `archive-${row.log.id}`,
      category: "archive",
      kindLabel: ARCHIVE_KIND_LABEL[row.log.kind] ?? row.log.kind,
      title: row.itemTitle,
      snippet: summarizeText(row.log.content),
      occurredAt: tz.iso,
      ymd: tz.ymd,
      timeLabel: tz.hm,
      href: entryDetailHref(sectionOf(row.itemType).key, row.itemId),
      meta: metaParts.length ? metaParts.join(" · ") : typeMeta?.label ?? null,
      coverUrl: row.itemCoverUrl,
      itemType: row.itemType,
      accent: WORKBENCH_TIMELINE_CATEGORY_MAP.archive.accent,
    });
  }

  events.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

  const offset = (page - 1) * pageSize;
  const rows = events.slice(offset, offset + pageSize);

  return {
    rows,
    total,
    page,
    pageSize,
    categoryCounts,
  };
  };

  if (!dbArg && page === 1) {
    return getOrLoadPageSnapshot(
      db,
      `workbench-timeline:${filter}:${opts.year ?? "all"}:${pageSize}`,
      30_000,
      load,
      true,
    );
  }
  return load();
}
