/**
 * Demo seed — populates a realistic library so the UI can be previewed.
 * Run with:  pnpm seed         (skips if any items already exist)
 *            pnpm seed --force (adds demo entries on top of existing data)
 *            pnpm seed --reset (wipes the library, then seeds)
 *
 * Metadata is fetched through the real provider adapters when the network is
 * available; otherwise the curated fallbacks below are used.
 */
import { sql } from "drizzle-orm";
import { closeDb, getDb, schema } from "../src/db";
import { createItemFromMetadata } from "../src/lib/items";
import { steamProvider } from "../src/providers/steam";
import { bangumiProvider } from "../src/providers/bangumi";
import type { EntryStatus, MediaType } from "../src/db/schema";
import type { NormalizedItem } from "../src/providers/types";

const args = new Set(process.argv.slice(2));
const force = args.has("--force");
const reset = args.has("--reset");
const clear = args.has("--clear");

function iso(daysAgo: number, hour = 20) {
  const d = new Date(Date.now() - daysAgo * 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function at(daysAgo: number, hour = 20) {
  return new Date(`${iso(daysAgo)}T${String(hour).padStart(2, "0")}:00:00+08:00`);
}

interface SeedSpec {
  provider: "steam" | "bangumi";
  externalId: string;
  type: MediaType;
  fallbackTitle: string;
  fallbackCover?: string;
  fallbackYear?: number;
  fallbackGenres?: string[];
  fallbackSummary?: string;
  status: EntryStatus;
  rating?: number;
  progress?: number;
  progressTotal?: number;
  hours?: number;
  platform?: string;
  completion?: "none" | "main" | "main_extra" | "completionist";
  startedDaysAgo?: number;
  finishedDaysAgo?: number;
  note?: string;
  watchedEpisodes?: number;
  review?: string;
}

const GAMES: SeedSpec[] = [
  {
    provider: "steam",
    externalId: "1245620",
    type: "game",
    fallbackTitle: "ELDEN RING",
    hours: 78.5,
    status: "in_progress",
    rating: 9,
    platform: "Steam",
    startedDaysAgo: 210,
    completion: "main",
    note: "二周目在打碎星，想慢慢把支线补完。",
    review:
      "## 交界地的黄昏\n\n第一次走进宁姆格福时，远处那棵黄金树几乎让我屏住呼吸。\n\n它的难度并不温柔，但每一次死亡之后，地图上都多了一条可走的路线。这是我近十年最喜欢的探索体验。",
  },
  {
    provider: "steam",
    externalId: "1086940",
    type: "game",
    fallbackTitle: "Baldur's Gate 3",
    hours: 126,
    status: "completed",
    rating: 9.5,
    platform: "Steam",
    startedDaysAgo: 420,
    finishedDaysAgo: 380,
    completion: "main_extra",
    review:
      "## 不只是一款游戏\n\n三四百小时里，我换了三种不同的同伴组合。最打动我的是它真的允许你失败：\n\n> 每一个骰子都算数，每一次选择都会在某处被记住。\n\n年度最佳，没有之一。",
  },
  {
    provider: "steam",
    externalId: "1145360",
    type: "game",
    fallbackTitle: "Hades",
    hours: 42,
    status: "completed",
    rating: 9,
    platform: "Steam",
    finishedDaysAgo: 320,
    completion: "completionist",
  },
  {
    provider: "steam",
    externalId: "413150",
    type: "game",
    fallbackTitle: "Stardew Valley",
    hours: 64,
    status: "in_progress",
    rating: 8.5,
    platform: "Steam",
    startedDaysAgo: 700,
    note: "第三年春天，农场终于有点样子了。",
  },
  {
    provider: "steam",
    externalId: "367520",
    type: "game",
    fallbackTitle: "Hollow Knight",
    hours: 38,
    status: "completed",
    rating: 9.5,
    platform: "Steam",
    finishedDaysAgo: 300,
    completion: "main_extra",
  },
  {
    provider: "steam",
    externalId: "2358720",
    type: "game",
    fallbackTitle: "黑神话：悟空",
    hours: 26,
    status: "in_progress",
    rating: 8,
    platform: "Steam",
    startedDaysAgo: 60,
    completion: "main",
  },
  {
    provider: "steam",
    externalId: "1687950",
    type: "game",
    fallbackTitle: "Persona 5 Royal",
    status: "planned",
  },
  {
    provider: "steam",
    externalId: "620",
    type: "game",
    fallbackTitle: "Portal 2",
    hours: 12,
    status: "completed",
    rating: 9,
    platform: "Steam",
    finishedDaysAgo: 150,
    completion: "main",
  },
];

const ANIME: SeedSpec[] = [
  {
    provider: "bangumi",
    externalId: "400602",
    type: "anime_series",
    fallbackTitle: "葬送的芙莉莲",
    fallbackCover: "https://lain.bgm.tv/pic/cover/l/13/c5/400602_ZI8Y9.jpg",
    fallbackYear: 2023,
    fallbackGenres: ["奇幻", "治愈", "冒险"],
    status: "in_progress",
    rating: 9,
    watchedEpisodes: 18,
    progressTotal: 28,
    startedDaysAgo: 55,
    note: "每一集都像一篇短篇小说。",
    review:
      "## 时间尺度上的温柔\n\n芙莉莲用了整整一季来回答一个问题：当寿命长到几乎无限，**什么才值得被记住**。\n\n没有激烈的冲突，却有极稳的情绪调度。看完会想给很久没联系的人发条消息。",
  },
  {
    provider: "bangumi",
    externalId: "395378",
    type: "anime_series",
    fallbackTitle: "迷宫饭",
    fallbackCover: "https://lain.bgm.tv/pic/cover/l/c5/88/395378_jztpO.jpg",
    fallbackYear: 2024,
    fallbackGenres: ["奇幻", "美食", "喜剧"],
    status: "completed",
    rating: 8.5,
    watchedEpisodes: 24,
    progressTotal: 24,
    startedDaysAgo: 120,
    finishedDaysAgo: 70,
  },
  {
    provider: "bangumi",
    externalId: "328609",
    type: "anime_series",
    fallbackTitle: "孤独摇滚！",
    fallbackCover: "https://lain.bgm.tv/pic/cover/l/e2/e7/328609_2EHLJ.jpg",
    fallbackYear: 2022,
    fallbackGenres: ["音乐", "喜剧", "校园"],
    status: "completed",
    rating: 9,
    watchedEpisodes: 12,
    progressTotal: 12,
    startedDaysAgo: 200,
    finishedDaysAgo: 160,
  },
  {
    provider: "bangumi",
    externalId: "285666",
    type: "anime_series",
    fallbackTitle: "进击的巨人 最终季",
    fallbackCover: "https://lain.bgm.tv/pic/cover/l/88/6b/285666_bS9Sw.jpg",
    fallbackYear: 2020,
    fallbackGenres: ["奇幻", "战争"],
    status: "completed",
    rating: 8.5,
    watchedEpisodes: 16,
    progressTotal: 16,
    startedDaysAgo: 260,
    finishedDaysAgo: 210,
  },
  {
    provider: "bangumi",
    externalId: "394260",
    type: "anime_series",
    fallbackTitle: "我心里危险的东西",
    fallbackCover: "https://lain.bgm.tv/pic/cover/l/01/ee/394260_VMqvV.jpg",
    fallbackYear: 2023,
    fallbackGenres: ["恋爱", "校园"],
    status: "in_progress",
    rating: 8,
    watchedEpisodes: 9,
    progressTotal: 12,
    startedDaysAgo: 25,
  },
  {
    provider: "bangumi",
    externalId: "309311",
    type: "anime_series",
    fallbackTitle: "赛博朋克：边缘行者",
    fallbackCover: "https://lain.bgm.tv/pic/cover/l/39/83/309311_dJU58.jpg",
    fallbackYear: 2022,
    fallbackGenres: ["科幻", "动作"],
    status: "completed",
    rating: 8.5,
    watchedEpisodes: 10,
    progressTotal: 10,
    startedDaysAgo: 90,
    finishedDaysAgo: 85,
  },
];

const MOVIES: SeedSpec[] = [
  {
    provider: "bangumi",
    externalId: "354531",
    type: "movie",
    fallbackTitle: "沙丘2",
    fallbackCover: "https://lain.bgm.tv/pic/cover/l/7f/87/354531_Qd9I7.jpg",
    fallbackYear: 2024,
    fallbackGenres: ["科幻", "史诗"],
    status: "completed",
    rating: 8.5,
    startedDaysAgo: 100,
    finishedDaysAgo: 98,
  },
  {
    provider: "bangumi",
    externalId: "114365",
    type: "movie",
    fallbackTitle: "星际穿越",
    fallbackCover: "https://lain.bgm.tv/pic/cover/l/69/05/114365_O26a7.jpg",
    fallbackYear: 2014,
    fallbackGenres: ["科幻", "剧情"],
    status: "completed",
    rating: 9.5,
    startedDaysAgo: 45,
    finishedDaysAgo: 44,
    note: "第三次看，还是在书架那里哭了。",
  },
  {
    provider: "bangumi",
    externalId: "328957",
    type: "movie",
    fallbackTitle: "花束般的恋爱",
    fallbackCover: "https://lain.bgm.tv/pic/cover/l/26/4c/328957_5S0jG.jpg",
    fallbackYear: 2021,
    fallbackGenres: ["爱情", "剧情"],
    status: "completed",
    rating: 8,
    startedDaysAgo: 35,
    finishedDaysAgo: 34,
  },
  {
    provider: "bangumi",
    externalId: "377241",
    type: "movie",
    fallbackTitle: "疯狂的麦克斯4：狂暴之路",
    fallbackCover: "https://lain.bgm.tv/pic/cover/l/00/bb/377241_zWW6Q.jpg",
    fallbackYear: 2015,
    fallbackGenres: ["动作", "科幻"],
    status: "completed",
    rating: 8,
    startedDaysAgo: 20,
    finishedDaysAgo: 19,
  },
  {
    provider: "bangumi",
    externalId: "384319",
    type: "movie",
    fallbackTitle: "瞬息全宇宙",
    fallbackCover: "https://lain.bgm.tv/pic/cover/l/b3/fa/384319_9mm8u.jpg",
    fallbackYear: 2022,
    fallbackGenres: ["科幻", "家庭"],
    status: "completed",
    rating: 7.5,
    startedDaysAgo: 12,
    finishedDaysAgo: 11,
  },
];

const BOOKS: SeedSpec[] = [
  {
    provider: "bangumi",
    externalId: "9585",
    type: "book",
    fallbackTitle: "三体",
    fallbackCover: "https://lain.bgm.tv/pic/cover/l/da/52/9585_ZhcrW.jpg",
    fallbackYear: 2008,
    fallbackGenres: ["科幻", "小说"],
    status: "completed",
    rating: 9,
    progressTotal: 302,
    startedDaysAgo: 80,
    finishedDaysAgo: 40,
    note: "黑暗森林法则第一次读的时候后背发凉。",
  },
  {
    provider: "bangumi",
    externalId: "920",
    type: "book",
    fallbackTitle: "挪威的森林",
    fallbackCover: "https://lain.bgm.tv/pic/cover/l/6d/0f/920_85mPM.jpg",
    fallbackYear: 1987,
    fallbackGenres: ["小说", "爱情"],
    status: "in_progress",
    rating: 8,
    progressTotal: 320,
    startedDaysAgo: 18,
  },
  {
    provider: "bangumi",
    externalId: "557158",
    type: "book",
    fallbackTitle: "克拉拉与太阳",
    fallbackCover: "https://lain.bgm.tv/pic/cover/l/8e/6c/557158_Z3661.jpg",
    fallbackYear: 2021,
    fallbackGenres: ["小说", "科幻"],
    status: "completed",
    rating: 8.5,
    progressTotal: 400,
    startedDaysAgo: 160,
    finishedDaysAgo: 130,
    review:
      "## 太阳总会回来\n\n石黑一雄写 AI，却几乎不写技术。克拉拉全部的信仰就是太阳——一种近乎宗教的乐观。\n\n合上书之后很久，我还在想「被替换」这件事。",
  },
  {
    provider: "bangumi",
    externalId: "11236",
    type: "book",
    fallbackTitle: "人类衰退之后",
    fallbackCover: "https://lain.bgm.tv/pic/cover/l/5d/df/11236_z7ftb.jpg",
    fallbackYear: 2007,
    fallbackGenres: ["小说", "奇幻"],
    status: "planned",
  },
];

async function resolveSeedItem(spec: SeedSpec): Promise<NormalizedItem> {
  try {
    const provider = spec.provider === "steam" ? steamProvider : bangumiProvider;
    const detail = await provider.getDetail(spec.externalId, spec.type);
    if (detail?.title) return detail;
  } catch (error) {
    console.warn(`  · ${spec.fallbackTitle}: 拉取元数据失败（${(error as Error).message}），使用内置数据`);
  }

  return {
    provider: spec.provider,
    externalId: spec.externalId,
    type: spec.type,
    title: spec.fallbackTitle,
    coverUrl:
      spec.fallbackCover ??
      (spec.provider === "steam"
        ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${spec.externalId}/header.jpg`
        : undefined),
    year: spec.fallbackYear,
    genres: spec.fallbackGenres ?? [],
    summary: spec.fallbackSummary,
    details:
      spec.type === "book"
        ? { book: { pageCount: spec.progressTotal ?? 300 } }
        : spec.type === "game"
          ? { game: { platforms: ["Steam"] } }
          : { video: { episodesCount: spec.progressTotal, seasonsCount: 1 } },
  };
}

async function seedEntry(spec: SeedSpec) {
  const db = await getDb();
  const meta = await resolveSeedItem(spec);
  if (spec.provider === "steam" && meta.type !== "game") meta.type = "game";
  if (spec.type === "book") meta.type = "book";

  const { item, entry } = await createItemFromMetadata(meta, {
    status: spec.status,
    entry: { source: "manual" },
  });
  if (!entry) return;

  const finishedAt = spec.finishedDaysAgo !== undefined ? iso(spec.finishedDaysAgo) : null;
  const startedAt = spec.startedDaysAgo !== undefined ? iso(spec.startedDaysAgo) : null;

  await db
    .update(schema.entries)
    .set({
      status: spec.status,
      rating: spec.rating !== undefined ? String(spec.rating) : null,
      progress: spec.progress ?? spec.watchedEpisodes ?? null,
      progressTotal: spec.progressTotal ?? entry.progressTotal,
      totalTimeMin: spec.hours ? Math.round(spec.hours * 60) : entry.totalTimeMin,
      startedAt,
      finishedAt,
      completion: spec.completion ?? "none",
      platform: spec.platform ?? null,
      favorite: (spec.rating ?? 0) >= 9,
      privateNote: spec.note ?? null,
      source: "manual",
      updatedAt: new Date(),
    })
    .where(sql`${schema.entries.id} = ${entry.id}`);


  // Videos: one episode log per watched episode, spread between start and finish.
  if (spec.watchedEpisodes && spec.type !== "book") {
    const total = spec.watchedEpisodes;
    const start = spec.startedDaysAgo ?? 60;
    const end = spec.finishedDaysAgo ?? 0;
    for (let episode = 1; episode <= total; episode += 1) {
      const ratio = total === 1 ? 1 : episode / total;
      const daysAgo = Math.max(end, Math.round(start - (start - end) * ratio));
      await db.insert(schema.logs).values({
        entryId: entry.id,
        kind: "episode_watch",
        occurredAt: new Date(at(daysAgo, 18).getTime() + episode * 60 * 1000),
        durationMin: 24,
        progressFrom: episode - 1,
        progressTo: episode,
        meta: { season: 1, episode },
      });
    }
  }

  // Movies: a watch log (and a rewatch for Interstellar).
  if (spec.type === "movie") {
    await db.insert(schema.logs).values({
      entryId: entry.id,
      kind: "watch",
      occurredAt: at(spec.finishedDaysAgo ?? 30, 21),
      durationMin: 150,
      content: spec.note ?? null,
    });
    if (spec.externalId === "114365") {
      await db.insert(schema.logs).values({
        entryId: entry.id,
        kind: "watch",
        occurredAt: at(400, 21),
        durationMin: 169,
        content: "第一次在电影院看。",
      });
    }
  }

  // Books: reading sessions.
  if (spec.type === "book") {
    const totalPages = spec.progressTotal ?? 300;
    const sessions = spec.status === "completed" ? 6 : spec.status === "in_progress" ? 3 : 0;
    let page = 0;
    for (let i = 0; i < sessions; i += 1) {
      const pages = Math.round(totalPages / 6);
      const from = page;
      page = Math.min(totalPages, page + pages);
      await db.insert(schema.logs).values({
        entryId: entry.id,
        kind: "read_session",
        occurredAt: at(Math.max(0, (spec.startedDaysAgo ?? 30) - i * 5), 22),
        durationMin: 35 + i * 5,
        progressFrom: from,
        progressTo: page,
        content: i === 0 ? "开篇就抓住了我。" : null,
      });
    }
    if (spec.status === "in_progress") {
      await db
        .update(schema.entries)
        .set({ progress: page, totalTimeMin: sessions * 40, updatedAt: new Date() })
        .where(sql`${schema.entries.id} = ${entry.id}`);
    }
  }

  if (spec.review) {
    await db.insert(schema.reviews).values({
      entryId: entry.id,
      title: spec.review.split("\n")[0].replace(/^#+\s*/, ""),
      body: spec.review,
      ratingSnapshot: spec.rating !== undefined ? String(spec.rating) : null,
    });
  }

  return { entryId: entry.id, itemId: item.id };
}

async function resetLibrary() {
  const db = await getDb();
  console.log("清空现有数据…");
  await db.delete(schema.collectionEntries);
  await db.delete(schema.collections);
  await db.delete(schema.reviews);
  await db.delete(schema.logs);
  await db.delete(schema.entries);
  await db.delete(schema.itemPersons);
  await db.delete(schema.persons);
  await db.delete(schema.externalIds);
  await db.delete(schema.gameDetails);
  await db.delete(schema.videoDetails);
  await db.delete(schema.bookDetails);
  await db.delete(schema.items);
  await db.delete(schema.providerCache);
  await db.delete(schema.syncRuns);
}

async function main() {
  const db = await getDb();
  if (clear) {
    await resetLibrary();
    console.log("演示数据已清空，现在是一个空档案。");
    await closeDb();
    return;
  }
  const existing = await db.select({ value: sql<number>`count(*)::int` }).from(schema.items);
  if ((existing[0]?.value ?? 0) > 0 && !force && !reset) {
    console.log(`库里已有 ${existing[0].value} 个条目，跳过。使用 --force 追加，或 --reset 清空后重新生成。`);
    await closeDb();
    return;
  }

  if (reset) await resetLibrary();

  await db
    .insert(schema.settings)
    .values({ key: "reading.goal", value: { v: 12 }, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: { v: 12 } } });

  const specs = [...GAMES, ...ANIME, ...MOVIES, ...BOOKS];
  console.log(`开始生成 ${specs.length} 个演示条目…`);
  const created: Array<{ entryId: string; itemId: string; spec: SeedSpec }> = [];

  for (const spec of specs) {
    try {
      const result = await seedEntry(spec);
      if (result) created.push({ ...result, spec });
      console.log(`  ✓ ${spec.fallbackTitle}`);
    } catch (error) {
      console.error(`  ✗ ${spec.fallbackTitle}`, error);
    }
  }

  // Derive total time from the generated logs (same behaviour as the API).
  await db.execute(sql`
    UPDATE entries
    SET total_time_min = COALESCE(
      (SELECT SUM(duration_min)::int FROM logs WHERE logs.entry_id = entries.id),
      total_time_min
    )
    WHERE total_time_min IS NULL OR total_time_min = 0
  `);

  const pick = (...titles: string[]) =>    created
      .filter((row) => titles.includes(row.spec.fallbackTitle))
      .map((row) => row.entryId);

  const bestOf2026 = pick(
    "葬送的芙莉莲",
    "Baldur's Gate 3",
    "ELDEN RING",
    "孤独摇滚！",
    "星际穿越",
    "三体",
  );
  const rewatch = pick("星际穿越", "疯狂的麦克斯4：狂暴之路", "Portal 2");
  const slowRead = pick("挪威的森林", "克拉拉与太阳", "人类衰退之后");

  for (const [name, description, entryIds] of [
    ["2026 年度最佳", "这一年真正打动我的作品，按喜欢程度排序。", bestOf2026],
    ["想再重看一次", "看过一遍还不够的。", rewatch],
    ["慢慢读的书", "不着急读完，留到晚上慢慢翻。", slowRead],
  ] as const) {
    if (!entryIds.length) continue;
    const inserted = await db
      .insert(schema.collections)
      .values({ name, description })
      .returning({ id: schema.collections.id });
    await db
      .insert(schema.collectionEntries)
      .values(entryIds.map((entryId, index) => ({ collectionId: inserted[0].id, entryId, ordering: index })))
      .onConflictDoNothing();
  }

  console.log(`完成：${created.length} 个条目已写入。`);
  await closeDb();
}

main().catch(async (error) => {
  console.error(error);
  await closeDb();
  process.exit(1);
});
