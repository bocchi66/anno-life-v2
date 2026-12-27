import { and, count, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { SECTIONS, type SectionKey } from "@/lib/media";
import { getSetting } from "@/lib/settings";

export const SECTION_ORDER: SectionKey[] = ["games", "movies", "anime", "books"];

const APP_TZ = /^[A-Za-z0-9_/+-]+$/.test(process.env.TZ?.trim() ?? "")
  ? process.env.TZ!.trim()
  : "Asia/Shanghai";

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

export async function overviewStats(year: number): Promise<OverviewStats> {
  const db = await getDb();

  const totals = await db
    .select({ type: schema.items.type, value: count() })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .groupBy(schema.items.type);

  const completed = await db
    .select({ type: schema.items.type, value: count() })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .where(eq(schema.entries.status, "completed"))
    .groupBy(schema.items.type);

  const completedYear = await db
    .select({ type: schema.items.type, value: count() })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .where(
      and(
        eq(schema.entries.status, "completed"),
        isNotNull(schema.entries.finishedAt),
        sql`extract(year from ${schema.entries.finishedAt}) = ${year}`,
      ),
    )
    .groupBy(schema.items.type);

  const [timeRows, logRows, ratingRows] = await Promise.all([
    db.select({ value: sql<number>`coalesce(sum(${schema.entries.totalTimeMin}), 0)::int` }).from(schema.entries),
    db
      .select({
        minutes: sql<number>`coalesce(sum(${schema.logs.durationMin}), 0)::int`,
        entries: count(),
      })
      .from(schema.logs)
      .where(sql`extract(year from (${schema.logs.occurredAt} AT TIME ZONE ${APP_TZ})) = ${year}`),
    db
      .select({ value: sql<number>`avg(${schema.entries.rating})::float8` })
      .from(schema.entries)
      .where(isNotNull(schema.entries.rating)),
  ]);

  const zero = (): Record<SectionKey, number> => ({ games: 0, movies: 0, anime: 0, books: 0 });
  const result: OverviewStats = {
    totals: zero(),
    completedThisYear: zero(),
    completedTotal: zero(),
    totalTimeMin: timeRows[0]?.value ?? 0,
    loggedTimeMin: logRows[0]?.minutes ?? 0,
    logCount: Number(logRows[0]?.entries ?? 0),
    averageRating: ratingRows[0]?.value ? Number(ratingRows[0].value.toFixed(2)) : null,
    year,
  };

  for (const [section, config] of Object.entries(SECTIONS) as Array<[SectionKey, (typeof SECTIONS)[SectionKey]]>) {
    for (const type of config.types) {
      result.totals[section] += totals.find((r) => r.type === type)?.value ?? 0;
      result.completedTotal[section] += completed.find((r) => r.type === type)?.value ?? 0;
      result.completedThisYear[section] += completedYear.find((r) => r.type === type)?.value ?? 0;
    }
  }

  return result;
}

export async function monthlyCompletions(year: number) {
  const db = await getDb();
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
        sql`extract(year from ${schema.entries.finishedAt}) = ${year}`,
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
    const target = months.find((m) => m.month === row.month);
    if (!target) continue;
    target[config.key] += row.value;
    target.total += row.value;
  }
  return months;
}

export async function monthlyActivity(year: number) {
  const db = await getDb();
  const rows = await db
    .select({
      month: sql<number>`extract(month from (${schema.logs.occurredAt} AT TIME ZONE ${APP_TZ}))::int`,
      minutes: sql<number>`coalesce(sum(${schema.logs.durationMin}), 0)::int`,
      value: count(),
    })
    .from(schema.logs)
    .where(sql`extract(year from (${schema.logs.occurredAt} AT TIME ZONE ${APP_TZ})) = ${year}`)
    .groupBy(sql`1`);

  return Array.from({ length: 12 }, (_, i) => {
    const row = rows.find((r) => r.month === i + 1);
    return { month: i + 1, label: `${i + 1}月`, minutes: row?.minutes ?? 0, count: Number(row?.value ?? 0) };
  });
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

  const top = await db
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
    .limit(10);

  const statuses = await db
    .select({ status: schema.entries.status, value: count() })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .where(eq(schema.items.type, "game"))
    .groupBy(schema.entries.status);

  const platforms = await db
    .select({ name: schema.entries.platform, value: count() })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .where(and(eq(schema.items.type, "game"), isNotNull(schema.entries.platform)))
    .groupBy(schema.entries.platform)
    .orderBy(desc(count()))
    .limit(10);

  const completedThisYear = await db
    .select({ value: count() })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .where(
      and(
        eq(schema.items.type, "game"),
        eq(schema.entries.status, "completed"),
        isNotNull(schema.entries.finishedAt),
        sql`extract(year from ${schema.entries.finishedAt}) = ${year}`,
      ),
    );

  const totalTimeRows = await db
    .select({ value: sql<number>`coalesce(sum(${schema.entries.totalTimeMin}), 0)::int` })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .where(eq(schema.items.type, "game"));

  const totalGames = statuses.reduce((sum, row) => sum + row.value, 0);
  const completed = statuses.find((s) => s.status === "completed")?.value ?? 0;
  const backlog =
    (statuses.find((s) => s.status === "planned")?.value ?? 0) +
    (statuses.find((s) => s.status === "wishlist")?.value ?? 0);

  return {
    top,
    statuses: statuses.map((s) => ({ status: s.status, value: s.value })),
    platforms: platforms.filter((p) => p.name).map((p) => ({ name: p.name as string, value: p.value })),
    completionRate: totalGames ? Math.round((completed / totalGames) * 100) : 0,
    backlog,
    completedThisYear: completedThisYear[0]?.value ?? 0,
    totalTimeMin: totalTimeRows[0]?.value ?? 0,
  };
}

export async function readingStats(year: number) {
  const db = await getDb();
  const goal = Number(await getSetting("reading.goal", 0)) || 0;

  const bookTypes = SECTIONS.books.types;

  const completed = await db
    .select({ value: count() })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .where(
      and(
        inArray(schema.items.type, bookTypes),
        eq(schema.entries.status, "completed"),
        isNotNull(schema.entries.finishedAt),
        sql`extract(year from ${schema.entries.finishedAt}) = ${year}`,
      ),
    );

  const pages = await db
    .select({ value: sql<number>`coalesce(sum(${schema.bookDetails.pageCount}), 0)::int` })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .innerJoin(schema.bookDetails, eq(schema.bookDetails.itemId, schema.items.id))
    .where(
      and(
        inArray(schema.items.type, bookTypes),
        eq(schema.entries.status, "completed"),
        isNotNull(schema.entries.finishedAt),
        sql`extract(year from ${schema.entries.finishedAt}) = ${year}`,
      ),
    );

  const minutes = await db
    .select({ value: sql<number>`coalesce(sum(${schema.logs.durationMin}), 0)::int` })
    .from(schema.logs)
    .innerJoin(schema.entries, eq(schema.entries.id, schema.logs.entryId))
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .where(
      and(
        inArray(schema.items.type, bookTypes),
        sql`extract(year from (${schema.logs.occurredAt} AT TIME ZONE ${APP_TZ})) = ${year}`,
      ),
    );

  const booksCompleted = completed[0]?.value ?? 0;
  return {
    goal,
    completed: booksCompleted,
    progress: goal ? Math.min(100, Math.round((booksCompleted / goal) * 100)) : 0,
    pages: pages[0]?.value ?? 0,
    minutes: minutes[0]?.value ?? 0,
  };
}

export interface HeatmapDay {
  date: string;
  count: number;
  minutes: number;
}

/** Log totals for one year: used by the stats header and the year report. */
export async function activityYearTotals(year: number): Promise<{ count: number; minutes: number }> {
  const db = await getDb();
  const rows = await db
    .select({
      count: count(),
      minutes: sql<number>`coalesce(sum(${schema.logs.durationMin}), 0)::int`,
    })
    .from(schema.logs)
    .where(sql`extract(year from (${schema.logs.occurredAt} AT TIME ZONE ${APP_TZ})) = ${year}`);
  return { count: Number(rows[0]?.count ?? 0), minutes: rows[0]?.minutes ?? 0 };
}

export async function activityHeatmap(year: number): Promise<HeatmapDay[]> {
  const db = await getDb();
  const rows = await db
    .select({
      date: sql<string>`to_char(${schema.logs.occurredAt} AT TIME ZONE ${APP_TZ}, 'YYYY-MM-DD')`,
      count: count(),
      minutes: sql<number>`coalesce(sum(${schema.logs.durationMin}), 0)::int`,
    })
    .from(schema.logs)
    .where(sql`extract(year from (${schema.logs.occurredAt} AT TIME ZONE ${APP_TZ})) = ${year}`)
    .groupBy(sql`1`)
    .orderBy(sql`1`);
  return rows.map((r) => ({ date: r.date, count: Number(r.count), minutes: r.minutes }));
}

export async function topRated(year: number, limit = 8) {
  const db = await getDb();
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
        sql`extract(year from coalesce(${schema.entries.finishedAt}, (${schema.entries.updatedAt} AT TIME ZONE ${APP_TZ})::date)) = ${year}`,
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
  return result;
}
