import { and, asc, count, desc, eq, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Entry, EntryStatus, Item, MediaType } from "@/db/schema";
import { SECTIONS, type SectionKey } from "@/lib/media";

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

  const [{ value: total }] = await db
    .select({ value: count() })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .where(where);

  const rows = await db
    .select({ entry: schema.entries, item: schema.items })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .where(where)
    .orderBy(sortExpression(params.sort))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const itemIds = rows.map((r) => r.item.id);

  const [games, videos, books] = await Promise.all([
    itemIds.length
      ? db.select().from(schema.gameDetails).where(inArray(schema.gameDetails.itemId, itemIds))
      : Promise.resolve([]),
    itemIds.length
      ? db.select().from(schema.videoDetails).where(inArray(schema.videoDetails.itemId, itemIds))
      : Promise.resolve([]),
    itemIds.length
      ? db.select().from(schema.bookDetails).where(inArray(schema.bookDetails.itemId, itemIds))
      : Promise.resolve([]),
  ]);

  const entries = rows.map((row) => ({
    entry: row.entry,
    item: row.item,
    gameDetail: games.find((g) => g.itemId === row.item.id),
    videoDetail: videos.find((v) => v.itemId === row.item.id),
    bookDetail: books.find((b) => b.itemId === row.item.id),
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
  const types = SECTIONS[section].types;
  const years = await db
    .selectDistinct({ year: schema.items.year })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .where(and(inArray(schema.items.type, types), isNotNull(schema.items.year)))
    .orderBy(desc(schema.items.year));

  let countries: Array<{ name: string; value: number }> = [];
  if (section === "movies" || section === "anime") {
    // Co-productions are filed under their first country only, so a title
    // appears once in the filter instead of under every producing country.
    const expression = sql`(${schema.items.countries})[1]`;
    const rows = await db
      .select({ name: sql<string>`${expression}`, value: count() })
      .from(schema.items)
      .innerJoin(schema.entries, eq(schema.entries.itemId, schema.items.id))
      .where(inArray(schema.items.type, types))
      .groupBy(sql`${expression}`)
      .orderBy(desc(count()))
      .limit(30);
    countries = rows.filter((row) => row.name);
  }

  const genreExpression = sql`unnest(${schema.items.genres})`;
  const genreQueryLimit = section !== "games" ? 500 : 40;
  const genreRows = await db
    .select({ name: sql<string>`${genreExpression}`, value: count() })
    .from(schema.items)
    .innerJoin(schema.entries, eq(schema.entries.itemId, schema.items.id))
    .where(inArray(schema.items.type, types))
    .groupBy(sql`${genreExpression}`)
    .orderBy(desc(count()))
    .limit(genreQueryLimit);
  const genres = filterSectionGenres(section, genreRows, 40);

  const ratingRows = await db
    .select({ rating: schema.entries.rating, value: count() })
    .from(schema.entries)
    .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
    .where(and(inArray(schema.items.type, types), isNotNull(schema.entries.rating)))
    .groupBy(schema.entries.rating)
    .orderBy(desc(schema.entries.rating));
  const ratings = ratingRows
    .map((row) => ({ value: Number(row.rating), count: row.value }))
    .filter((row) => Number.isFinite(row.value));

  return {
    years: years.map((y) => y.year).filter((y): y is number => y !== null),
    countries,
    genres,
    ratings,
  };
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

  for (const section of Object.keys(SECTIONS) as SectionKey[]) {
    const types = SECTIONS[section].types;
    const rows = await db
      .select({ entry: schema.entries, item: schema.items })
      .from(schema.entries)
      .innerJoin(schema.items, eq(schema.items.id, schema.entries.itemId))
      .where(and(inArray(schema.items.type, types), eq(schema.entries.status, "in_progress")))
      .orderBy(desc(schema.entries.updatedAt))
      .limit(limitPerSection);

    const itemIds = rows.map((r) => r.item.id);
    const [videos, books, games] = await Promise.all([
      itemIds.length
        ? db.select().from(schema.videoDetails).where(inArray(schema.videoDetails.itemId, itemIds))
        : Promise.resolve([]),
      itemIds.length
        ? db.select().from(schema.bookDetails).where(inArray(schema.bookDetails.itemId, itemIds))
        : Promise.resolve([]),
      itemIds.length
        ? db.select().from(schema.gameDetails).where(inArray(schema.gameDetails.itemId, itemIds))
        : Promise.resolve([]),
    ]);

    result[section] = rows.map((row) => ({
      entry: row.entry,
      item: row.item,
      videoDetail: videos.find((v) => v.itemId === row.item.id),
      bookDetail: books.find((b) => b.itemId === row.item.id),
      gameDetail: games.find((g) => g.itemId === row.item.id),
    }));
  }

  return result;
}
