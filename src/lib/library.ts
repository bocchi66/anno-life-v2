import { and, asc, count, desc, eq, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Entry, EntryStatus, Item, MediaType } from "@/db/schema";
import { SECTIONS, sectionOf, type SectionKey } from "@/lib/media";
import { getPerfBucket } from "@/lib/perf-cache";

export type SortKey = "added" | "updated" | "finished" | "rating" | "title" | "time" | "release";

export interface LibraryEntry {
  entry: Entry;
  item: Item;
  gameDetail?: typeof schema.gameDetails.$inferSelect;
  videoDetail?: typeof schema.videoDetails.$inferSelect;
  bookDetail?: typeof schema.bookDetails.$inferSelect;
}

export interface LibraryQuery {
  section?: SectionKey;
  type?: MediaType;
  statuses?: EntryStatus[];
  year?: number;
  country?: string;
  genre?: string;
  rating?: number;
  unrated?: boolean;
  favorite?: boolean;
  query?: string;
  sort?: SortKey;
  page?: number;
  pageSize?: number;
  entryIds?: string[];
}

function sortExpression(sort: SortKey = "updated"): SQL {
  switch (sort) {
    case "added":
      return sql`${schema.entries.createdAt} DESC NULLS LAST`;
    case "finished":
      return sql`${schema.entries.finishedAt} DESC NULLS LAST`;
    case "rating":
      return sql`${schema.entries.rating} DESC NULLS LAST`;
    case "title":
      return sql`${schema.items.title} ASC`;
    case "time":
      return sql`${schema.entries.totalTimeMin} DESC NULLS LAST`;
    case "release":
      return sql`${schema.items.releaseDate} DESC NULLS LAST`;
    case "updated":
    default:
      return sql`${schema.entries.updatedAt} DESC NULLS LAST`;
  }
}

export async function listLibrary(params: LibraryQuery = {}): Promise<{
  entries: LibraryEntry[];
  total: number;
  page: number;
  pageSize: number;
}> {
  const db = await getDb();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(200, Math.max(1, params.pageSize ?? 48));

  const conditions: SQL[] = [];
  const types = params.type ? [params.type] : params.section ? SECTIONS[params.section].types : undefined;
  if (types?.length) conditions.push(inArray(schema.items.type, types));
  if (params.statuses?.length) conditions.push(inArray(schema.entries.status, params.statuses));
  if (params.year) conditions.push(eq(schema.items.year, params.year));
  if (params.country) conditions.push(sql`(${schema.items.countries})[1] = ${params.country}`);
  if (params.genre) conditions.push(sql`${params.genre} = ANY(${schema.items.genres})`);
  if (params.rating !== undefined) conditions.push(sql`${schema.entries.rating} = ${params.rating}`);
  if (params.unrated) conditions.push(isNull(schema.entries.rating));
  if (params.favorite) conditions.push(eq(schema.entries.favorite, true));
  if (params.entryIds?.length) conditions.push(inArray(schema.entries.id, params.entryIds));
  if (params.query?.trim()) {
    const q = `%${params.query.trim()}%`;
    conditions.push(
      or(
        sql`${schema.items.title} ILIKE ${q}`,
        sql`${schema.items.originalTitle} ILIKE ${q}`,
        sql`array_to_string(${schema.items.aliases}, ' ') ILIKE ${q}`,
      )!,
    );
  }
  const where = conditions.length ? and(...conditions) : undefined;

  const [[{ value: total }], rows] = await Promise.all([
    db
      .select({ value: count() })
      .from(schema.entries)
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(where),
    db
      .select({ entry: schema.entries, item: schema.items })
      .from(schema.entries)
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(where)
      .orderBy(sortExpression(params.sort))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
  ]);

  const gameItemIds: string[] = [];
  const videoItemIds: string[] = [];
  const bookItemIds: string[] = [];
  for (const row of rows) {
    const sec = sectionOf(row.item.type).key;
    if (sec === "games") gameItemIds.push(row.item.id);
    else if (sec === "books") bookItemIds.push(row.item.id);
    else videoItemIds.push(row.item.id);
  }

  const [games, videos, books] = await Promise.all([
    gameItemIds.length
      ? db.select().from(schema.gameDetails).where(inArray(schema.gameDetails.itemId, gameItemIds))
      : Promise.resolve([]),
    videoItemIds.length
      ? db.select().from(schema.videoDetails).where(inArray(schema.videoDetails.itemId, videoItemIds))
      : Promise.resolve([]),
    bookItemIds.length
      ? db.select().from(schema.bookDetails).where(inArray(schema.bookDetails.itemId, bookItemIds))
      : Promise.resolve([]),
  ]);

  const gameMap = new Map(games.map((g) => [g.itemId, g]));
  const videoMap = new Map(videos.map((v) => [v.itemId, v]));
  const bookMap = new Map(books.map((b) => [b.itemId, b]));

  const entries = rows.map((row) => ({
    entry: row.entry,
    item: row.item,
    gameDetail: gameMap.get(row.item.id),
    videoDetail: videoMap.get(row.item.id),
    bookDetail: bookMap.get(row.item.id),
  }));

  return { entries, total, page, pageSize };
}

export async function getEntryBundleByItem(itemId: string) {
  const db = await getDb();
  const [entryRows, itemRows] = await Promise.all([
    db.select().from(schema.entries).where(eq(schema.entries.itemId, itemId)).limit(1),
    db.select().from(schema.items).where(eq(schema.items.id, itemId)).limit(1),
  ]);
  if (!itemRows[0]) return null;

  const entry = entryRows[0];
  const [games, videos, books] = await Promise.all([
    db.select().from(schema.gameDetails).where(eq(schema.gameDetails.itemId, itemId)).limit(1),
    db.select().from(schema.videoDetails).where(eq(schema.videoDetails.itemId, itemId)).limit(1),
    db.select().from(schema.bookDetails).where(eq(schema.bookDetails.itemId, itemId)).limit(1),
  ]);

  return {
    item: itemRows[0],
    entry: entry ?? null,
    gameDetail: games[0],
    videoDetail: videos[0],
    bookDetail: books[0],
  };
}

const MOVIE_MAINSTREAM_GENRES = new Set(
  [
    "剧情",
    "喜剧",
    "动作",
    "冒险",
    "科幻",
    "奇幻",
    "悬疑",
    "惊悚",
    "恐怖",
    "犯罪",
    "爱情",
    "家庭",
    "战争",
    "历史",
    "纪录",
    "纪录片",
    "动画",
    "音乐",
    "歌舞",
    "西部",
    "武侠",
    "古装",
    "传记",
    "运动",
    "灾难",
    "儿童",
    "真人秀",
    "脱口秀",
    "新闻",
    "肥皂剧",
    "电视电影",
    "drama",
    "comedy",
    "action",
    "adventure",
    "science fiction",
    "sci-fi & fantasy",
    "action & adventure",
    "war & politics",
    "fantasy",
    "mystery",
    "thriller",
    "horror",
    "crime",
    "romance",
    "family",
    "war",
    "history",
    "documentary",
    "animation",
    "music",
    "musical",
    "western",
    "kids",
    "reality",
    "talk",
    "news",
    "soap",
    "tv movie",
  ].map((s) => s.toLowerCase()),
);

const ANIME_MAINSTREAM_GENRES = new Set(
  [
    ...MOVIE_MAINSTREAM_GENRES,
    "热血",
    "战斗",
    "日常",
    "治愈",
    "校园",
    "恋爱",
    "异世界",
    "机战",
    "推理",
    "搞笑",
    "致郁",
    "催泪",
    "励志",
    "竞技",
    "偶像",
    "美食",
    "百合",
    "后宫",
    "纯爱",
    "青春",
    "职场",
    "仙侠",
    "玄幻",
    "魔法",
    "魔幻",
    "神魔",
    "猎奇",
    "智斗",
    "穿越",
    "重生",
    "末世",
    "赛博朋克",
    "蒸汽朋克",
    "群像",
    "slice of life",
    "supernatural",
    "suspense",
    "mecha",
    "sports",
    "sci-fi",
  ].map((s) => s.toLowerCase()),
);

const BOOK_MAINSTREAM_GENRES = new Set(
  [
    "小说",
    "文学",
    "科幻",
    "奇幻",
    "玄幻",
    "武侠",
    "仙侠",
    "悬疑",
    "推理",
    "侦探",
    "惊悚",
    "恐怖",
    "历史",
    "传记",
    "哲学",
    "心理学",
    "社会学",
    "政治",
    "经济学",
    "经济",
    "商业",
    "管理",
    "金融",
    "科学",
    "科普",
    "数学",
    "物理",
    "计算机",
    "编程",
    "技术",
    "艺术",
    "设计",
    "建筑",
    "音乐",
    "摄影",
    "诗歌",
    "散文",
    "随笔",
    "纪实",
    "非虚构",
    "旅行",
    "游记",
    "美食",
    "生活",
    "教育",
    "语言",
    "宗教",
    "轻小说",
    "漫画",
    "绘本",
    "言情",
    "青春",
    "成长",
    "古典文学",
    "外国文学",
    "中国文学",
    "fiction",
    "nonfiction",
    "non-fiction",
    "literature",
    "literary criticism",
    "science fiction",
    "fantasy",
    "mystery",
    "thriller",
    "horror",
    "romance",
    "historical fiction",
    "history",
    "biography",
    "biography & autobiography",
    "autobiography",
    "philosophy",
    "psychology",
    "social science",
    "sociology",
    "political science",
    "economics",
    "business & economics",
    "business",
    "science",
    "mathematics",
    "computers",
    "technology",
    "technology & engineering",
    "art",
    "design",
    "architecture",
    "music",
    "photography",
    "poetry",
    "essays",
    "drama",
    "travel",
    "cooking",
    "education",
    "language arts & disciplines",
    "religion",
    "self-help",
    "health & fitness",
    "juvenile fiction",
    "young adult fiction",
    "comics & graphic novels",
    "graphic novels",
    "manga",
    "comics",
    "manhua",
    "light novel",
  ].map((s) => s.toLowerCase()),
);

/** Keep only mainstream genres for movies/anime/books so misc tags do not clutter the filter. */
export function filterSectionGenres(
  section: SectionKey,
  rows: Array<{ name: string; value: number }>,
  limit = 40,
): Array<{ name: string; value: number }> {
  const allowList =
    section === "movies"
      ? MOVIE_MAINSTREAM_GENRES
      : section === "anime"
        ? ANIME_MAINSTREAM_GENRES
        : section === "books"
          ? BOOK_MAINSTREAM_GENRES
          : null;

  return rows
    .filter((row) => {
      const name = row.name?.trim();
      if (!name) return false;
      return allowList ? allowList.has(name.toLowerCase()) : true;
    })
    .slice(0, limit);
}

/** Filter facets (available years, plus countries for video sections). */
export async function libraryFacets(section: SectionKey) {
  const db = await getDb();
  const bucket = getPerfBucket(db, true);
  const cached = bucket.libraryFacets.get(section);
  if (cached) return cached;

  const genBefore = bucket.facetsGen;
  const types = SECTIONS[section].types;
  const genreExpression = sql`unnest(${schema.items.genres})`;
  const genreQueryLimit = section !== "games" ? 500 : 40;
  const countryExpression = sql`(${schema.items.countries})[1]`;

  const [years, countryRows, genreRows, ratingRows] = await Promise.all([
    db
      .selectDistinct({ year: schema.items.year })
      .from(schema.entries)
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(and(inArray(schema.items.type, types), isNotNull(schema.items.year)))
      .orderBy(desc(schema.items.year)),
    section === "movies" || section === "anime"
      ? db
          .select({ name: sql<string>`${countryExpression}`, value: count() })
          .from(schema.items)
          .innerJoin(schema.entries, eq(schema.entries.itemId, schema.items.id))
          .where(inArray(schema.items.type, types))
          .groupBy(sql`${countryExpression}`)
          .orderBy(desc(count()))
          .limit(30)
      : Promise.resolve([] as Array<{ name: string; value: number }>),
    db
      .select({ name: sql<string>`${genreExpression}`, value: count() })
      .from(schema.items)
      .innerJoin(schema.entries, eq(schema.entries.itemId, schema.items.id))
      .where(inArray(schema.items.type, types))
      .groupBy(sql`${genreExpression}`)
      .orderBy(desc(count()))
      .limit(genreQueryLimit),
    db
      .select({ rating: schema.entries.rating, value: count() })
      .from(schema.entries)
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(and(inArray(schema.items.type, types), isNotNull(schema.entries.rating)))
      .groupBy(schema.entries.rating)
      .orderBy(desc(schema.entries.rating)),
  ]);

  const countries = countryRows.filter((row) => row.name);
  const genres = filterSectionGenres(section, genreRows, 40);
  const ratings = ratingRows
    .map((row) => ({ value: Number(row.rating), count: row.value }))
    .filter((row) => Number.isFinite(row.value));

  const facets = {
    years: years.map((y) => y.year).filter((y): y is number => y !== null),
    countries,
    genres,
    ratings,
  };
  if (bucket.facetsGen === genBefore) {
    bucket.libraryFacets.set(section, facets);
  }
  return facets;
}

export async function sectionCounts(section: SectionKey) {
  const db = await getDb();
  const rows = await db
    .select({ status: schema.entries.status, value: count() })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .where(inArray(schema.items.type, SECTIONS[section].types))
    .groupBy(schema.entries.status);
  const map: Record<string, number> = {};
  let total = 0;
  for (const row of rows) {
    map[row.status] = row.value;
    total += row.value;
  }
  return { ...map, total };
}

export async function inProgressEntries(limitPerSection = 6) {
  const db = await getDb();
  const result: Record<SectionKey, LibraryEntry[]> = {
    games: [],
    movies: [],
    anime: [],
    books: [],
  };

  const rankedRes = await db.execute<{ entry_id: string; item_id: string; section_key: SectionKey }>(sql`
    WITH ranked AS (
      SELECT
        e.id AS entry_id,
        e.item_id,
        CASE
          WHEN i.type = 'game' THEN 'games'
          WHEN i.type IN ('movie', 'tv', 'documentary') THEN 'movies'
          WHEN i.type IN ('anime_series', 'anime_movie') THEN 'anime'
          ELSE 'books'
        END AS section_key,
        ROW_NUMBER() OVER (
          PARTITION BY CASE
            WHEN i.type = 'game' THEN 'games'
            WHEN i.type IN ('movie', 'tv', 'documentary') THEN 'movies'
            WHEN i.type IN ('anime_series', 'anime_movie') THEN 'anime'
            ELSE 'books'
          END
          ORDER BY e.updated_at DESC
        ) AS rn
      FROM entries e
      INNER JOIN items i ON i.id = e.item_id
      WHERE e.status = 'in_progress'
    )
    SELECT entry_id, item_id, section_key
    FROM ranked
    WHERE rn <= ${limitPerSection}
    ORDER BY section_key, rn
  `);

  const rankedRows = rankedRes.rows as Array<{
    entry_id: string;
    item_id: string;
    section_key: SectionKey;
  }>;
  if (rankedRows.length === 0) return result;

  const entryIds = rankedRows.map((r) => r.entry_id);
  const gameItemIds: string[] = [];
  const videoItemIds: string[] = [];
  const bookItemIds: string[] = [];
  for (const r of rankedRows) {
    if (r.section_key === "games") gameItemIds.push(r.item_id);
    else if (r.section_key === "books") bookItemIds.push(r.item_id);
    else videoItemIds.push(r.item_id);
  }

  const [rows, games, videos, books] = await Promise.all([
    db
      .select({ entry: schema.entries, item: schema.items })
      .from(schema.entries)
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(inArray(schema.entries.id, entryIds)),
    gameItemIds.length
      ? db.select().from(schema.gameDetails).where(inArray(schema.gameDetails.itemId, gameItemIds))
      : Promise.resolve([]),
    videoItemIds.length
      ? db.select().from(schema.videoDetails).where(inArray(schema.videoDetails.itemId, videoItemIds))
      : Promise.resolve([]),
    bookItemIds.length
      ? db.select().from(schema.bookDetails).where(inArray(schema.bookDetails.itemId, bookItemIds))
      : Promise.resolve([]),
  ]);

  const rowByEntryId = new Map(rows.map((r) => [r.entry.id, r]));
  const gameMap = new Map(games.map((g) => [g.itemId, g]));
  const videoMap = new Map(videos.map((v) => [v.itemId, v]));
  const bookMap = new Map(books.map((b) => [b.itemId, b]));

  for (const meta of rankedRows) {
    const row = rowByEntryId.get(meta.entry_id);
    if (!row) continue;
    result[meta.section_key].push({
      entry: row.entry,
      item: row.item,
      videoDetail: videoMap.get(row.item.id),
      bookDetail: bookMap.get(row.item.id),
      gameDetail: gameMap.get(row.item.id),
    });
  }

  return result;
}
