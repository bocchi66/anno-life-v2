import { cache } from "react";
import { and, count, desc, eq, gte, inArray, isNotNull, lt, lte, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { SECTIONS, type SectionKey } from "@/lib/media";
import { getPerfBucket } from "@/lib/perf-cache";
import { getSetting } from "@/lib/settings";

const withRequestCache = <T extends (...args: never[]) => unknown>(fn: T): T =>
  typeof cache === "function" ? cache(fn) : fn;

export const SECTION_ORDER: SectionKey[] = ["games", "movies", "anime", "books"];

const APP_TZ = /^[A-Za-z0-9_/+-]+$/.test(process.env.TZ?.trim() ?? "")
  ? process.env.TZ!.trim()
  : "Asia/Shanghai";

function zonedMidnightUtc(year: number, month1Based: number, day: number, tz = APP_TZ): Date {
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
      const wallMs = Date.UTC(get("year"), get("month") - 1, get("day"), hr, get("minute"), get("second"));
      return wallMs - utcMs;
    };
    const guess1 = targetUtcMs - measureOffset(targetUtcMs);
    return new Date(targetUtcMs - measureOffset(guess1));
  } catch {
    return new Date(targetUtcMs);
  }
}

function tzYearBounds(year: number) {
  return {
    startDate: `${year}-01-01`,
    endDate: `${year}-12-31`,
    startUtc: zonedMidnightUtc(year, 1, 1),
    endUtc: zonedMidnightUtc(year + 1, 1, 1),
  };
}

function typesOf(section: SectionKey) {
  return SECTIONS[section].types;
}

export interface OverviewStats {
  totals: Record<SectionKey, number>;
  completedThisYear: Record<SectionKey, number>;
  completedTotal: Record<SectionKey, number>;
  totalTimeMin: number;
  loggedTimeMin: number;
  logCount: number;
  averageRating: number | null;
  year: number;
}

const getYearlyDailyLogs = withRequestCache(async (year: number): Promise<HeatmapDay[]> => {
  const db = await getDb();
  const { startUtc, endUtc } = tzYearBounds(year);
  const rows = await db
    .select({
      date: sql<string>`to_char(${schema.logs.occurredAt} AT TIME ZONE ${APP_TZ}, 'YYYY-MM-DD')`,
      count: count(),
      minutes: sql<number>`coalesce(sum(${schema.logs.durationMin}), 0)::int`,
    })
    .from(schema.logs)
    .where(and(gte(schema.logs.occurredAt, startUtc), lt(schema.logs.occurredAt, endUtc)))
    .groupBy(sql`1`)
    .orderBy(sql`1`);
  return rows.map((r) => ({ date: r.date, count: Number(r.count), minutes: r.minutes }));
});

export async function overviewStats(year: number): Promise<OverviewStats> {
  const db = await getDb();
  const { startDate, endDate } = tzYearBounds(year);

  const [typeRows, dailyLogs] = await Promise.all([
    db
      .select({
        type: schema.items.type,
        total: count(),
        completed: sql<number>`count(*) FILTER (WHERE ${schema.entries.status} = 'completed')::int`,
        completedYear: sql<number>`count(*) FILTER (WHERE ${schema.entries.status} = 'completed' AND ${schema.entries.finishedAt} >= ${startDate} AND ${schema.entries.finishedAt} <= ${endDate})::int`,
        totalTimeMin: sql<number>`coalesce(sum(${schema.entries.totalTimeMin}), 0)::bigint`,
        ratingCount: sql<number>`count(${schema.entries.rating})::int`,
        ratingSum: sql<number>`coalesce(sum(${schema.entries.rating}), 0)::float8`,
      })
      .from(schema.entries)
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .groupBy(schema.items.type),
    getYearlyDailyLogs(year),
  ]);

  let totalTimeMin = 0;
  let ratingCount = 0;
  let ratingSum = 0;
  const byType = new Map(typeRows.map((r) => [r.type, r]));

  for (const row of typeRows) {
    totalTimeMin += Number(row.totalTimeMin ?? 0);
    ratingCount += Number(row.ratingCount ?? 0);
    ratingSum += Number(row.ratingSum ?? 0);
  }

  let logCount = 0;
  let loggedTimeMin = 0;
  for (const d of dailyLogs) {
    logCount += d.count;
    loggedTimeMin += d.minutes;
  }

  const zero = (): Record<SectionKey, number> => ({ games: 0, movies: 0, anime: 0, books: 0 });
  const result: OverviewStats = {
    totals: zero(),
    completedThisYear: zero(),
    completedTotal: zero(),
    totalTimeMin,
    loggedTimeMin,
    logCount,
    averageRating: ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(2)) : null,
    year,
  };

  for (const [section, config] of Object.entries(SECTIONS) as Array<[SectionKey, (typeof SECTIONS)[SectionKey]]>) {
    for (const type of config.types) {
      const row = byType.get(type);
      if (!row) continue;
      result.totals[section] += Number(row.total ?? 0);
      result.completedTotal[section] += Number(row.completed ?? 0);
      result.completedThisYear[section] += Number(row.completedYear ?? 0);
    }
  }

  return result;
}

export async function monthlyCompletions(year: number) {
  const db = await getDb();
  const { startDate, endDate } = tzYearBounds(year);
  const rows = await db
    .select({
      month: sql<number>`extract(month from ${schema.entries.finishedAt})::int`,
      type: schema.items.type,
      value: count(),
    })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .where(
      and(
        isNotNull(schema.entries.finishedAt),
        gte(schema.entries.finishedAt, startDate),
        lte(schema.entries.finishedAt, endDate),
      ),
    )
    .groupBy(sql`1`, schema.items.type);

  const months = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    label: `${i + 1}月`,
    games: 0,
    movies: 0,
    anime: 0,
    books: 0,
    total: 0,
  }));

  for (const row of rows) {
    const config = Object.values(SECTIONS).find((s) => s.types.includes(row.type));
    if (!config) continue;
    const target = months[row.month - 1];
    if (!target) continue;
    target[config.key] += row.value;
    target.total += row.value;
  }
  return months;
}

export async function monthlyActivity(year: number) {
  const dailyLogs = await getYearlyDailyLogs(year);
  const months = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    label: `${i + 1}月`,
    minutes: 0,
    count: 0,
  }));
  for (const row of dailyLogs) {
    const mon = Number(row.date.slice(5, 7));
    const target = months[mon - 1];
    if (!target) continue;
    target.minutes += row.minutes;
    target.count += row.count;
  }
  return months;
}

export async function ratingDistribution() {
  const db = await getDb();
  const rows = await db
    .select({
      bucket: sql<number>`least(9, greatest(0, floor(${schema.entries.rating})::int))`,
      value: count(),
    })
    .from(schema.entries)
    .where(isNotNull(schema.entries.rating))
    .groupBy(sql`1`)
    .orderBy(sql`1`);

  return Array.from({ length: 10 }, (_, i) => {
    const bucket = i;
    const value =
      bucket === 9
        ? rows
            .filter((r) => r.bucket === 9 || r.bucket === 10)
            .reduce((sum, r) => sum + r.value, 0)
        : (rows.find((r) => r.bucket === bucket)?.value ?? 0);
    return {
      bucket,
      label: `${bucket}–${bucket + 1}`,
      value,
    };
  });
}

export async function genreDistribution(limit = 12) {
  const db = await getDb();
  const expression = sql`unnest(${schema.items.genres})`;
  const rows = await db
    .select({ name: sql<string>`${expression}`, value: count() })
    .from(schema.items)
    .innerJoin(schema.entries, eq(schema.entries.itemId, schema.items.id))
    .groupBy(sql`${expression}`)
    .orderBy(desc(count()))
    .limit(limit);
  return rows.filter((r) => r.name);
}

export async function decadeDistribution() {
  const db = await getDb();
  const rows = await db
    .select({
      decade: sql<number>`(floor(${schema.items.year} / 10) * 10)::int`,
      value: count(),
    })
    .from(schema.items)
    .innerJoin(schema.entries, eq(schema.entries.itemId, schema.items.id))
    .where(isNotNull(schema.items.year))
    .groupBy(sql`1`)
    .orderBy(sql`1`);
  return rows.map((r) => ({ label: `${r.decade}s`, value: r.value, decade: r.decade }));
}

export async function countryDistribution(limit = 10) {
  const db = await getDb();
  const expression = sql`unnest(${schema.items.countries})`;
  const rows = await db
    .select({ name: sql<string>`${expression}`, value: count() })
    .from(schema.items)
    .innerJoin(schema.entries, eq(schema.entries.itemId, schema.items.id))
    .groupBy(sql`${expression}`)
    .orderBy(desc(count()))
    .limit(limit);
  return rows.filter((r) => r.name);
}

export async function gameStats(year: number) {
  const db = await getDb();
  const { startDate, endDate } = tzYearBounds(year);

  const [top, statusAgg, platforms] = await Promise.all([
    db
      .select({
        id: schema.items.id,
        title: schema.items.title,
        coverUrl: schema.items.coverUrl,
        coverLocal: schema.items.coverLocal,
        minutes: sql<number>`coalesce(${schema.entries.totalTimeMin}, 0)::int`,
        status: schema.entries.status,
      })
      .from(schema.entries)
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(and(eq(schema.items.type, "game"), isNotNull(schema.entries.totalTimeMin)))
      .orderBy(desc(schema.entries.totalTimeMin))
      .limit(10),
    db
      .select({
        status: schema.entries.status,
        value: count(),
        completedYear: sql<number>`count(*) FILTER (WHERE ${schema.entries.status} = 'completed' AND ${schema.entries.finishedAt} >= ${startDate} AND ${schema.entries.finishedAt} <= ${endDate})::int`,
        timeMin: sql<number>`coalesce(sum(${schema.entries.totalTimeMin}), 0)::bigint`,
      })
      .from(schema.entries)
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(eq(schema.items.type, "game"))
      .groupBy(schema.entries.status),
    db
      .select({ name: schema.entries.platform, value: count() })
      .from(schema.entries)
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(and(eq(schema.items.type, "game"), isNotNull(schema.entries.platform)))
      .groupBy(schema.entries.platform)
      .orderBy(desc(count()))
      .limit(10),
  ]);

  let totalGames = 0;
  let completed = 0;
  let backlog = 0;
  let completedThisYear = 0;
  let totalTimeMin = 0;
  for (const s of statusAgg) {
    totalGames += s.value;
    if (s.status === "completed") completed += s.value;
    if (s.status === "planned" || s.status === "wishlist") backlog += s.value;
    completedThisYear += Number(s.completedYear ?? 0);
    totalTimeMin += Number(s.timeMin ?? 0);
  }

  return {
    top,
    statuses: statusAgg.map((s) => ({ status: s.status, value: s.value })),
    platforms: platforms.filter((p) => p.name).map((p) => ({ name: p.name as string, value: p.value })),
    completionRate: totalGames ? Math.round((completed / totalGames) * 100) : 0,
    backlog,
    completedThisYear,
    totalTimeMin,
  };
}

export async function readingStats(year: number) {
  const db = await getDb();
  const bookTypes = SECTIONS.books.types;
  const { startDate, endDate, startUtc, endUtc } = tzYearBounds(year);

  const [goalRaw, bookAgg, minutesRows] = await Promise.all([
    getSetting("reading.goal", 0),
    db
      .select({
        completed: count(),
        pages: sql<number>`coalesce(sum(${schema.bookDetails.pageCount}), 0)::int`,
      })
      .from(schema.entries)
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .leftJoin(schema.bookDetails, eq(schema.bookDetails.itemId, schema.items.id))
      .where(
        and(
          inArray(schema.items.type, bookTypes),
          eq(schema.entries.status, "completed"),
          isNotNull(schema.entries.finishedAt),
          gte(schema.entries.finishedAt, startDate),
          lte(schema.entries.finishedAt, endDate),
        ),
      ),
    db
      .select({ value: sql<number>`coalesce(sum(${schema.logs.durationMin}), 0)::int` })
      .from(schema.logs)
      .innerJoin(schema.entries, eq(schema.entries.id, schema.logs.entryId))
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(
        and(
          inArray(schema.items.type, bookTypes),
          gte(schema.logs.occurredAt, startUtc),
          lt(schema.logs.occurredAt, endUtc),
        ),
      ),
  ]);

  const goal = Number(goalRaw) || 0;
  const booksCompleted = Number(bookAgg[0]?.completed ?? 0);
  return {
    goal,
    completed: booksCompleted,
    progress: goal ? Math.min(100, Math.round((booksCompleted / goal) * 100)) : 0,
    pages: bookAgg[0]?.pages ?? 0,
    minutes: minutesRows[0]?.value ?? 0,
  };
}

export interface HeatmapDay {
  date: string;
  count: number;
  minutes: number;
}

/** Log totals for one year: used by the stats header and the year report. */
export async function activityYearTotals(year: number): Promise<{ count: number; minutes: number }> {
  const dailyLogs = await getYearlyDailyLogs(year);
  let totalCount = 0;
  let totalMinutes = 0;
  for (const r of dailyLogs) {
    totalCount += r.count;
    totalMinutes += r.minutes;
  }
  return { count: totalCount, minutes: totalMinutes };
}

export async function activityHeatmap(year: number): Promise<HeatmapDay[]> {
  return getYearlyDailyLogs(year);
}

export async function topRated(year: number, limit = 8) {
  const db = await getDb();
  const { startDate, endDate, startUtc, endUtc } = tzYearBounds(year);
  return db
    .select({
      itemId: schema.items.id,
      title: schema.items.title,
      type: schema.items.type,
      coverUrl: schema.items.coverUrl,
      coverLocal: schema.items.coverLocal,
      rating: schema.entries.rating,
      finishedAt: schema.entries.finishedAt,
      entryId: schema.entries.id,
    })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .where(
      and(
        isNotNull(schema.entries.rating),
        or(
          and(
            isNotNull(schema.entries.finishedAt),
            gte(schema.entries.finishedAt, startDate),
            lte(schema.entries.finishedAt, endDate),
          ),
          and(
            sql`${schema.entries.finishedAt} IS NULL`,
            gte(schema.entries.updatedAt, startUtc),
            lt(schema.entries.updatedAt, endUtc),
          ),
        ),
      ),
    )
    .orderBy(desc(schema.entries.rating))
    .limit(limit);
}

export async function recentActivity(limit = 8) {
  const db = await getDb();
  return db
    .select({
      log: schema.logs,
      entry: schema.entries,
      item: schema.items,
    })
    .from(schema.logs)
    .innerJoin(schema.entries, eq(schema.entries.id, schema.logs.entryId))
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .orderBy(desc(schema.logs.occurredAt))
    .limit(limit);
}

export async function yearReport(year: number) {
  const [overview, months, activity, genres, ratings, games, reading, heatmap, top, countries] = await Promise.all([
    overviewStats(year),
    monthlyCompletions(year),
    monthlyActivity(year),
    genreDistribution(10),
    ratingDistribution(),
    gameStats(year),
    readingStats(year),
    activityHeatmap(year),
    topRated(year, 10),
    countryDistribution(8),
  ]);
  return { overview, months, activity, genres, ratings, games, reading, heatmap, top, countries, year };
}

/** Aggregate "per status" numbers for all sections, used by the sidebar and dashboard. */
export async function statusCounts() {
  const db = await getDb();
  const bucket = getPerfBucket(db, true);
  if (bucket.statusCounts) {
    return bucket.statusCounts;
  }

  const genBefore = bucket.statusCountsGen;
  const rows = await db
    .select({ type: schema.items.type, status: schema.entries.status, value: count() })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .groupBy(schema.items.type, schema.entries.status);

  const result: Record<SectionKey, Record<string, number>> = {
    games: {},
    movies: {},
    anime: {},
    books: {},
  };
  for (const row of rows) {
    const section = Object.values(SECTIONS).find((s) => s.types.includes(row.type));
    if (!section) continue;
    result[section.key][row.status] = (result[section.key][row.status] ?? 0) + row.value;
  }
  if (bucket.statusCountsGen === genBefore) {
    bucket.statusCounts = result;
  }
  return result;
}
