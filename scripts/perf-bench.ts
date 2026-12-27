/**
 * Isolated 3-year synthetic benchmark & micro-experiment suite for anno-life-v2.
 *
 * Usage:
 *   pnpm exec tsx scripts/perf-bench.ts --reseed
 *   pnpm exec tsx scripts/perf-bench.ts --skip-e2e
 *   pnpm exec tsx scripts/perf-bench.ts --skip-experiments
 *
 * Safety: Always runs against an isolated temp PGlite directory (never `.data/pglite`).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { spawn, execSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { count, eq, inArray } from "drizzle-orm";
import { chromium } from "playwright-core";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

const DEFAULT_OUT =
  "C:\\Users\\WINDOWS\\.gemini\\antigravity\\brain\\059c2772-eb70-40ba-b6ae-d0748f17f03a\\scratch\\perf-baseline-before.json";

function parseArgs(argv: string[]) {
  let benchDir = path.join(os.tmpdir(), "anno-life-perf-bench-v1");
  let reseed = false;
  let skipE2e = false;
  let skipExperiments = false;
  let outPath = DEFAULT_OUT;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dir" && argv[i + 1]) {
      benchDir = argv[++i]!;
    } else if (arg === "--reseed") {
      reseed = true;
    } else if (arg === "--skip-e2e") {
      skipE2e = true;
    } else if (arg === "--skip-experiments") {
      skipExperiments = true;
    } else if (arg === "--out" && argv[i + 1]) {
      outPath = argv[++i]!;
    }
  }
  return { benchDir: path.resolve(benchDir), reseed, skipE2e, skipExperiments, outPath: path.resolve(outPath) };
}

function assertIsolatedDir(targetDir: string) {
  const dotData = path.resolve(process.cwd(), ".data");
  const normalizedTarget = path.resolve(targetDir).toLowerCase();
  const normalizedDotData = dotData.toLowerCase();
  if (
    normalizedTarget === normalizedDotData ||
    normalizedTarget.startsWith(normalizedDotData + path.sep.toLowerCase()) ||
    normalizedTarget === path.resolve(process.cwd()).toLowerCase()
  ) {
    throw new Error(`Refusing unsafe benchmark directory inside workspace/.data: ${targetDir}`);
  }
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeUuid(tag: number, idx: number): string {
  const t = (tag >>> 0).toString(16).padStart(8, "0");
  const n = (idx >>> 0).toString(16).padStart(12, "0");
  return `${t}-0000-4000-8000-${n}`;
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function ymdFromDayOffset(baseUtcMs: number, offsetDays: number): string {
  const d = new Date(baseUtcMs + offsetDays * 86_400_000);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function tsFromDayOffset(baseUtcMs: number, offsetDays: number, hour: number, minute: number): Date {
  return new Date(baseUtcMs + offsetDays * 86_400_000 + hour * 3_600_000 + minute * 60_000);
}

function round(n: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function summarize(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  const p50 = sorted[Math.floor((sorted.length - 1) * 0.5)] ?? 0;
  const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)] ?? 0;
  const mean = samples.reduce((s, x) => s + x, 0) / Math.max(1, samples.length);
  const max = sorted[sorted.length - 1] ?? 0;
  return { p50: round(p50), p95: round(p95), mean: round(mean), max: round(max) };
}

async function insertChunks<T>(
  rows: T[],
  chunkSize: number,
  fn: (batch: T[]) => Promise<unknown>,
) {
  for (let i = 0; i < rows.length; i += chunkSize) {
    await fn(rows.slice(i, i + chunkSize));
  }
}

async function seedSyntheticDataset(db: any, schema: any) {
  const t0 = performance.now();
  const rand = mulberry32(20261227);
  const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)]!;
  const baseMs = Date.UTC(2024, 0, 1); // 2024-01-01
  const totalDays = 1091; // through ~2026-12-27
  const june2026StartOffset = Math.round((Date.UTC(2026, 5, 1) - baseMs) / 86_400_000); // day 882

  // 1. Focus areas (6)
  const focusAreaRows = ["工作创造", "健康体能", "深度学习", "生活兴趣", "财务规划", "人际关系"].map((name, i) => ({
    id: makeUuid(1, i + 1),
    name,
    description: `${name}长期领域`,
    color: ["#007AFF", "#34C759", "#AF52DE", "#FF9500", "#FF3B30", "#5AC8FA"][i]!,
    sortOrder: i,
    archived: false,
  }));
  await db.insert(schema.focusAreas).values(focusAreaRows);

  // 2. Goals (15) & Key Results (45)
  const goalRows = Array.from({ length: 15 }, (_, i) => ({
    id: makeUuid(2, i + 1),
    areaId: focusAreaRows[i % focusAreaRows.length]!.id,
    title: i < 3 ? `测试核心目标 #${i + 1}` : `年度关键目标 #${i + 1}`,
    description: `围绕个人成长与工程实践的目标描述 ${i + 1}`,
    status: (i < 9 ? "active" : i < 13 ? "completed" : "paused") as any,
    timeframe: i % 2 === 0 ? "2026" : "2026-Q2",
    startDate: "2026-01-01",
    targetDate: i < 9 ? "2026-12-31" : "2026-06-30",
    progress: Math.floor(rand() * 95),
    completedAt: i >= 9 && i < 13 ? tsFromDayOffset(baseMs, june2026StartOffset + i, 18, 0) : null,
  }));
  await db.insert(schema.goals).values(goalRows);

  const krRows = Array.from({ length: 45 }, (_, i) => ({
    id: makeUuid(3, i + 1),
    goalId: goalRows[Math.floor(i / 3)]!.id,
    title: `关键结果 KR-${i + 1}`,
    startValue: "0",
    currentValue: String(Math.floor(rand() * 80)),
    targetValue: "100",
    unit: "%",
    weight: 1,
    sortOrder: i % 3,
  }));
  await db.insert(schema.keyResults).values(krRows);

  // 3. Projects (18)
  const projectRows = Array.from({ length: 18 }, (_, i) => ({
    id: makeUuid(4, i + 1),
    areaId: focusAreaRows[i % focusAreaRows.length]!.id,
    goalId: goalRows[i % goalRows.length]!.id,
    title: i < 2 ? `测试工作台项目 #${i + 1}` : `个人项目推进 #${i + 1}`,
    description: `项目说明文本 ${i + 1}`,
    status: (i < 10 ? "active" : i < 14 ? "completed" : "planned") as any,
    color: "#007AFF",
    startDate: "2026-01-10",
    dueDate: "2026-07-15",
    completedAt: i >= 10 && i < 14 ? tsFromDayOffset(baseMs, june2026StartOffset + (i % 25), 20, 0) : null,
    sortOrder: i,
  }));
  await db.insert(schema.projects).values(projectRows);

  // 4. Items (1,000), Details (1,000), Entries (1,000)
  const typeBuckets: Array<[string, number]> = [
    ["game", 300],
    ["movie", 140],
    ["tv", 110],
    ["documentary", 50],
    ["anime_series", 140],
    ["anime_movie", 60],
    ["book", 80],
    ["light_novel", 40],
    ["essay", 30],
    ["knowledge", 20],
    ["comic", 30],
  ];
  const itemTypes: string[] = [];
  for (const [t, c] of typeBuckets) {
    for (let k = 0; k < c; k += 1) itemTypes.push(t);
  }

  const genrePool: Record<string, string[]> = {
    game: ["RPG", "动作", "独立游戏", "策略", "冒险", "剧情", "解谜", "模拟"],
    movie: ["剧情", "科幻", "悬疑", "动作", "喜剧", "动画", "犯罪", "奇幻"],
    anime: ["奇幻", "剧情", "科幻", "日常", "青春", "恋爱", "战斗", "校园"],
    book: ["小说", "科幻", "历史", "随笔", "技术", "哲学", "心理学", "悬疑"],
  };
  const countryPool = ["日本", "美国", "中国", "英国", "法国", "韩国", "德国"];
  const platformPool = ["PC", "Steam", "Switch", "PS5", "Steam Deck"];

  const itemRows: any[] = [];
  const gameDetailRows: any[] = [];
  const videoDetailRows: any[] = [];
  const bookDetailRows: any[] = [];
  const entryRows: any[] = [];

  for (let i = 0; i < 1000; i += 1) {
    const id = makeUuid(5, i + 1);
    const entryId = makeUuid(6, i + 1);
    const type = itemTypes[i]!;
    const bucket =
      type === "game"
        ? "game"
        : type.startsWith("anime")
          ? "anime"
          : ["book", "light_novel", "essay", "knowledge", "comic"].includes(type)
            ? "book"
            : "movie";
    const year = 1995 + (i % 32);
    const pool = genrePool[bucket]!;
    const genres = [pool[i % pool.length]!, pool[(i + 3) % pool.length]!];
    const countries = [countryPool[i % countryPool.length]!];
    const isTestItem = i % 25 === 0;
    const title = isTestItem ? `测试归档作品 ${type} #${i + 1}` : `Archive Work ${type} #${i + 1}`;
    const updatedOffset = Math.floor(rand() * totalDays);
    const updatedAt = tsFromDayOffset(baseMs, updatedOffset, 10 + (i % 12), i % 60);

    itemRows.push({
      id,
      type,
      title,
      originalTitle: `Original ${title}`,
      aliases: i % 5 === 0 ? [`别名-${i + 1}`] : [],
      summary: `作品简介 ${title}，收录于三年个人兴趣档案馆。`,
      releaseDate: `${year}-${pad2((i % 12) + 1)}-${pad2((i % 27) + 1)}`,
      year,
      genres,
      countries,
      languages: ["中文"],
      updatedAt,
      createdAt: updatedAt,
    });

    if (bucket === "game") {
      gameDetailRows.push({
        itemId: id,
        platforms: [platformPool[i % platformPool.length]!],
        developers: [`Dev Studio ${(i % 20) + 1}`],
        publishers: [`Publisher ${(i % 10) + 1}`],
        steamAppid: 100000 + i,
      });
    } else if (bucket === "book") {
      bookDetailRows.push({
        itemId: id,
        isbn13: `9787000${String(i).padStart(6, "0")}`,
        publisher: `出版社 ${(i % 15) + 1}`,
        pageCount: 180 + (i % 400),
      });
    } else {
      videoDetailRows.push({
        itemId: id,
        runtimeMin: type === "movie" || type === "anime_movie" ? 110 : 24,
        episodesCount: type === "movie" || type === "anime_movie" ? 1 : 12 + (i % 24),
        studio: [`Studio ${(i % 12) + 1}`],
      });
    }

    const r = rand();
    let status = "completed";
    if (r < 0.6) status = "completed";
    else if (r < 0.68) status = "in_progress";
    else if (r < 0.86) status = "planned";
    else if (r < 0.9) status = "long_term";
    else if (r < 0.94) status = "on_hold";
    else if (r < 0.98) status = "dropped";
    else status = "wishlist";

    // Ensure non-game doesn't trip game normalization and games use planned/long_term cleanly
    if (type === "game" && (status === "wishlist" || status === "on_hold")) {
      status = "planned";
    }

    // Place ~20% completed in 2026 and ~40 of them in 2026-06 for rich stats/calendar
    let startDayOffset = Math.max(0, updatedOffset - 15);
    let finishDayOffset = updatedOffset;
    if (status === "completed") {
      if (i % 5 === 0) {
        finishDayOffset = june2026StartOffset + (i % 28);
        startDayOffset = finishDayOffset - 7;
      } else if (i % 3 === 0) {
        finishDayOffset = 730 + (i % 350); // 2026
        startDayOffset = Math.max(730, finishDayOffset - 10);
      }
    }

    const rating =
      status === "completed" || status === "dropped"
        ? (5 + (i % 50) * 0.1).toFixed(1)
        : null;

    entryRows.push({
      id: entryId,
      itemId: id,
      status,
      rating,
      progress: status === "completed" ? 12 : status === "in_progress" ? 6 : 0,
      progressTotal: 12,
      totalTimeMin: status === "completed" ? 180 + (i % 1800) : status === "in_progress" ? 90 : 0,
      startedAt: ymdFromDayOffset(baseMs, startDayOffset),
      finishedAt: status === "completed" ? ymdFromDayOffset(baseMs, finishDayOffset) : null,
      completion: status === "completed" && type === "game" ? "main" : "none",
      platform: bucket === "game" ? platformPool[i % platformPool.length]! : null,
      favorite: i % 19 === 0,
      updatedAt,
      createdAt: updatedAt,
    });
  }

  await insertChunks(itemRows, 250, (b) => db.insert(schema.items).values(b));
  await insertChunks(gameDetailRows, 250, (b) => db.insert(schema.gameDetails).values(b));
  await insertChunks(videoDetailRows, 250, (b) => db.insert(schema.videoDetails).values(b));
  await insertChunks(bookDetailRows, 250, (b) => db.insert(schema.bookDetails).values(b));
  await insertChunks(entryRows, 250, (b) => db.insert(schema.entries).values(b));

  // 5. Logs (5,000) & Reviews (300) & Collections (10 + 100)
  const logKinds = ["watch", "episode_watch", "read_session", "note"] as const;
  const logRows = Array.from({ length: 5000 }, (_, i) => {
    const entry = entryRows[i % entryRows.length]!;
    // ~1,800 in 2026, ~200 in 2026-06
    const offset =
      i < 200
        ? june2026StartOffset + (i % 29)
        : i < 1800
          ? 730 + (i % 360)
          : Math.floor(rand() * 730);
    return {
      id: makeUuid(7, i + 1),
      entryId: entry.id,
      kind: logKinds[i % logKinds.length]!,
      occurredAt: tsFromDayOffset(baseMs, offset, 8 + (i % 15), i % 60),
      durationMin: 20 + (i % 90),
      content: i % 4 === 0 ? `第 ${i % 12 + 1} 次进度记录` : null,
    };
  });
  await insertChunks(logRows, 400, (b) => db.insert(schema.logs).values(b));

  const reviewRows = Array.from({ length: 300 }, (_, i) => {
    const offset = i < 20 ? june2026StartOffset + (i % 28) : Math.floor(rand() * totalDays);
    const dt = tsFromDayOffset(baseMs, offset, 21, i % 60);
    return {
      id: makeUuid(8, i + 1),
      entryId: entryRows[i]!.id,
      title: `短评标题 #${i + 1}`,
      body: `关于这部作品的一些感想与记录，第 ${i + 1} 篇短评。`,
      ratingSnapshot: entryRows[i]!.rating ?? "8.0",
      spoiler: false,
      createdAt: dt,
      updatedAt: dt,
    };
  });
  await insertChunks(reviewRows, 250, (b) => db.insert(schema.reviews).values(b));

  const colRows = Array.from({ length: 10 }, (_, i) => ({
    id: makeUuid(9, i + 1),
    name: `精选片单 #${i + 1}`,
    description: `个人收藏片单 ${i + 1}`,
  }));
  await db.insert(schema.collections).values(colRows);

  const colEntryRows: any[] = [];
  for (let c = 0; c < 10; c += 1) {
    for (let j = 0; j < 10; j += 1) {
      colEntryRows.push({
        collectionId: colRows[c]!.id,
        entryId: entryRows[c * 10 + j]!.id,
        ordering: j,
      });
    }
  }
  await db.insert(schema.collectionEntries).values(colEntryRows);

  // 6. Tasks (1,000) & Subtasks (2,000)
  const taskTagPool = ["工作", "生活", "阅读", "代码", "健康"];
  const taskRows = Array.from({ length: 1000 }, (_, i) => {
    const isOpen = i < 220;
    const status = isOpen ? (i % 3 === 0 ? "in_progress" : "todo") : i % 10 === 0 ? "cancelled" : "done";
    const offset = isOpen
      ? i < 90
        ? june2026StartOffset + (i % 28)
        : 1060 + (i % 30) // late 2026
      : i < 270
        ? june2026StartOffset + (i % 28)
        : Math.floor(rand() * totalDays);
    const startDate = ymdFromDayOffset(baseMs, offset);
    const dueDate = ymdFromDayOffset(baseMs, offset + (i % 3));
    const dt = tsFromDayOffset(baseMs, offset, 9 + (i % 10), i % 60);
    return {
      id: makeUuid(10, i + 1),
      title: i % 30 === 0 ? `测试待办事项 #${i + 1}` : `个人待办任务 #${i + 1}`,
      description: `任务详细备忘与步骤说明 ${i + 1}`,
      status,
      priority: (["p1", "p2", "p3", "p4"][i % 4]) as any,
      tags: [taskTagPool[i % taskTagPool.length]!],
      isAllDay: true,
      startDate,
      dueDate,
      completedAt: status === "done" ? tsFromDayOffset(baseMs, offset, 19, i % 60) : null,
      sortOrder: i % 50,
      projectId: projectRows[i % projectRows.length]!.id,
      goalId: goalRows[i % goalRows.length]!.id,
      linkedItemId: i % 10 === 0 ? itemRows[i % itemRows.length]!.id : null,
      createdAt: dt,
      updatedAt: dt,
    };
  });
  await insertChunks(taskRows, 250, (b) => db.insert(schema.tasks).values(b));

  const subtaskRows = Array.from({ length: 2000 }, (_, i) => ({
    id: makeUuid(11, i + 1),
    taskId: taskRows[Math.floor(i / 2)]!.id,
    title: `子任务步骤 ${(i % 2) + 1}`,
    completed: i % 3 === 0,
    sortOrder: i % 2,
  }));
  await insertChunks(subtaskRows, 400, (b) => db.insert(schema.taskSubtasks).values(b));

  // 7. Attachments (100), Memos (5,000), MemoRelations (150), Documents (50)
  const attachmentRows = Array.from({ length: 100 }, (_, i) => ({
    id: makeUuid(12, i + 1),
    filename: `bench-img-${i + 1}.png`,
    mimeType: "image/png",
    sizeBytes: 12040,
    storagePath: `bench/${i + 1}.png`,
    entityType: "memo",
    entityId: makeUuid(13, i + 1),
  }));
  await db.insert(schema.attachments).values(attachmentRows);

  const memoTags = [
    ["读书", "读书/技术"],
    ["灵感"],
    ["项目", "项目/工作台"],
    ["复盘"],
    ["电影", "书影音"],
    ["生活", "日常"],
    ["读书/文学"],
    ["思考", "方法论"],
  ];
  const memoRows = Array.from({ length: 5000 }, (_, i) => {
    const tags = memoTags[i % memoTags.length]!;
    const pinned = i < 8;
    const archived = i >= 4750; // ~5% archived
    const offset =
      i < 150
        ? june2026StartOffset + (i % 29)
        : Math.floor(((4999 - i) / 5000) * totalDays);
    const dt = tsFromDayOffset(baseMs, offset, 7 + (i % 16), i % 60);
    const hasTestKw = i % 15 === 0 ? " 测试关键词记录" : "";
    const tagLine = tags.map((t) => `#${t}`).join(" ");
    const content = `第 ${i + 1} 条闪念：记录今日工程思考与观察，持续积累长期复利。${hasTestKw}\n${tagLine}`;
    return {
      id: makeUuid(13, i + 1),
      content,
      tags,
      pinned,
      archived,
      attachmentIds: i < 100 ? [attachmentRows[i]!.id] : [],
      linkedItemId: i % 20 === 0 ? itemRows[i % itemRows.length]!.id : null,
      source: "web",
      createdAt: dt,
      updatedAt: dt,
    };
  });
  await insertChunks(memoRows, 300, (b) => db.insert(schema.memos).values(b));

  const memoRelRows = Array.from({ length: 150 }, (_, i) => ({
    id: makeUuid(14, i + 1),
    memoId: memoRows[i]!.id,
    relatedMemoId: memoRows[i + 200]!.id,
    relationType: "reference",
  }));
  await insertChunks(memoRelRows, 150, (b) => db.insert(schema.memoRelations).values(b));

  const docCats = ["知识笔记", "底层逻辑", "里程碑"];
  const docRows = Array.from({ length: 50 }, (_, i) => {
    const offset = i < 6 ? june2026StartOffset + (i * 4) : Math.floor(rand() * totalDays);
    const dt = tsFromDayOffset(baseMs, offset, 15, i);
    return {
      id: makeUuid(15, i + 1),
      title: i < 4 ? `测试长文档 #${i + 1}` : `个人知识库文档 #${i + 1}`,
      category: docCats[i % docCats.length]!,
      content: `# 章节标题 ${i + 1}\n\n这里是一段较长的结构化笔记正文，包含设计决策、经验总结与参考路径。\n\n- 要点 A\n- 要点 B`,
      tags: ["知识", docCats[i % docCats.length]!],
      pinned: i < 2,
      archived: false,
      createdAt: dt,
      updatedAt: dt,
    };
  });
  await db.insert(schema.documents).values(docRows);

  // 8. Habits (15) & HabitLogs (5,000)
  const habitRows = Array.from({ length: 15 }, (_, i) => ({
    id: makeUuid(16, i + 1),
    areaId: focusAreaRows[i % focusAreaRows.length]!.id,
    title: i < 2 ? `测试习惯 #${i + 1}` : `日常习惯 #${i + 1}`,
    frequencyType: "daily",
    targetPerPeriod: 1,
    color: "#34C759",
    sortOrder: i,
    archived: false,
  }));
  await db.insert(schema.habits).values(habitRows);

  // Ensure unique (habitId, logDate) across 5,000 rows: ~334 days × 15 habits
  const habitLogRows: any[] = [];
  for (let d = 0; d < 334 && habitLogRows.length < 5000; d += 1) {
    const dayOffset = totalDays - 1 - d * 3; // spread evenly over 3 years + recent 84 days
    const logDate = ymdFromDayOffset(baseMs, Math.max(0, dayOffset));
    for (let h = 0; h < 15 && habitLogRows.length < 5000; h += 1) {
      habitLogRows.push({
        id: makeUuid(17, habitLogRows.length + 1),
        habitId: habitRows[h]!.id,
        logDate,
        count: 1,
      });
    }
  }
  // Guarantee 2026-06 also has habit logs
  for (let d = 0; d < 10; d += 1) {
    const logDate = ymdFromDayOffset(baseMs, june2026StartOffset + d * 2);
    if (!habitLogRows.some((x) => x.habitId === habitRows[0]!.id && x.logDate === logDate)) {
      habitLogRows.push({
        id: makeUuid(17, habitLogRows.length + 1),
        habitId: habitRows[0]!.id,
        logDate,
        count: 1,
      });
    }
  }
  await insertChunks(habitLogRows, 400, (b) => db.insert(schema.habitLogs).values(b));

  // 9. Periodic Reviews (36 monthly across 2024-01 .. 2026-12)
  const prRows = Array.from({ length: 36 }, (_, i) => {
    const yr = 2024 + Math.floor(i / 12);
    const mo = (i % 12) + 1;
    const key = `${yr}-${pad2(mo)}`;
    const dt = new Date(Date.UTC(yr, mo - 1, 28, 20, 0, 0));
    return {
      id: makeUuid(18, i + 1),
      periodType: "monthly",
      periodKey: key,
      startDate: `${key}-01`,
      endDate: `${key}-28`,
      title: `${yr} 年 ${mo} 月复盘`,
      summaryMd: `本月复盘总结：测试关注点推进情况与下月目标校准。`,
      rating: 4 + (i % 2),
      createdAt: dt,
      updatedAt: dt,
    };
  });
  await db.insert(schema.periodicReviews).values(prRows);

  // 10. Finance Transactions (2,000) & Budgets (24)
  const finCats = ["餐饮", "交通", "日用", "数码", "书籍", "娱乐", "居住", "旅行", "工资", "奖金"];
  const finRows = Array.from({ length: 2000 }, (_, i) => {
    const r = rand();
    const txType = r < 0.8 ? "expense" : r < 0.95 ? "income" : "transfer";
    const offset = i < 80 ? june2026StartOffset + (i % 28) : Math.floor(((1999 - i) / 2000) * totalDays);
    const occurredOn = ymdFromDayOffset(baseMs, offset);
    const dt = tsFromDayOffset(baseMs, offset, 12 + (i % 8), i % 60);
    return {
      id: makeUuid(19, i + 1),
      txType,
      amountCents: txType === "income" ? 300000 + (i % 50) * 10000 : 1800 + (i % 40) * 1200,
      currency: "CNY",
      category: finCats[i % finCats.length]!,
      accountName: i % 2 === 0 ? "支付宝" : "微信支付",
      counterparty: `商户 ${(i % 50) + 1}`,
      note: i % 10 === 0 ? "月度常规消费" : null,
      occurredOn,
      occurredAt: dt,
      source: "manual",
      createdAt: dt,
      updatedAt: dt,
    };
  });
  await insertChunks(finRows, 300, (b) => db.insert(schema.financeTransactions).values(b));

  const budgetRows: any[] = [];
  for (const periodKey of ["2026-06", "2026-12", "2026-05"]) {
    for (let c = 0; c < 8; c += 1) {
      budgetRows.push({
        id: makeUuid(20, budgetRows.length + 1),
        periodKey,
        category: finCats[c]!,
        limitCents: 150000 + c * 30000,
      });
    }
  }
  await db.insert(schema.financeBudgets).values(budgetRows);

  // 11. Assets (40)
  const assetRows = Array.from({ length: 40 }, (_, i) => ({
    id: makeUuid(21, i + 1),
    name: i < 2 ? `测试数码设备 #${i + 1}` : `个人物品 #${i + 1}`,
    kind: (i < 30 ? "long_term" : "short_term") as any,
    status: (i < 28 ? "in_use" : i < 34 ? "idle" : "retired") as any,
    category: i % 2 === 0 ? "数码硬件" : "生活装备",
    brand: `Brand ${(i % 6) + 1}`,
    purchasePriceCents: 50000 + i * 25000,
    purchaseDate: ymdFromDayOffset(baseMs, i < 4 ? june2026StartOffset + i * 5 : i * 25),
    retiredDate: i >= 34 ? "2026-05-01" : null,
  }));
  await db.insert(schema.assets).values(assetRows);

  // 12. Body Metrics (360 distinct dates) & Exercise (20) & Workouts (240)
  const bodyRows = Array.from({ length: 360 }, (_, i) => {
    const offset = i < 15 ? june2026StartOffset + i * 2 : i * 3;
    const recordedOn = ymdFromDayOffset(baseMs, offset);
    // Avoid duplicates if offset collides with 2026-06 slice
    return {
      id: makeUuid(22, i + 1),
      recordedOn,
      weightKg: (65 + (i % 6) * 0.3).toFixed(2),
      sleepHours: (7.0 + (i % 4) * 0.4).toFixed(1),
      restingHr: 58 + (i % 10),
      steps: 6500 + (i % 50) * 120,
    };
  });
  // Deduplicate recordedOn safely before insert
  const seenBodyDate = new Set<string>();
  const uniqueBodyRows = bodyRows.filter((r) => {
    if (seenBodyDate.has(r.recordedOn)) return false;
    seenBodyDate.add(r.recordedOn);
    return true;
  });
  await insertChunks(uniqueBodyRows, 250, (b) => db.insert(schema.bodyMetrics).values(b));

  const exerciseRows = Array.from({ length: 20 }, (_, i) => ({
    id: makeUuid(23, i + 1),
    name: `训练动作 #${i + 1}`,
    category: i % 2 === 0 ? "力量" : "有氧",
    muscleGroup: i % 3 === 0 ? "胸背" : "下肢",
    defaultUnit: "次",
  }));
  await db.insert(schema.exerciseLibrary).values(exerciseRows);

  const workoutRows = Array.from({ length: 240 }, (_, i) => ({
    id: makeUuid(24, i + 1),
    workoutDate: ymdFromDayOffset(baseMs, i < 10 ? june2026StartOffset + i * 3 : i * 4),
    title: `训练计划 #${(i % 4) + 1}`,
    durationMin: 35 + (i % 35),
    calories: 220 + (i % 200),
    exercises: [{ exerciseId: exerciseRows[0]!.id, name: exerciseRows[0]!.name, sets: 4, reps: 10 }],
  }));
  await db.insert(schema.workoutLogs).values(workoutRows);

  // 13. Focus Sessions (300), Shop Rewards (10), Coin Ledger (450)
  const focusRows = Array.from({ length: 300 }, (_, i) => {
    const offset = i < 20 ? june2026StartOffset + (i % 28) : Math.floor(rand() * totalDays);
    const startedAt = tsFromDayOffset(baseMs, offset, 14 + (i % 6), 0);
    const endedAt = new Date(startedAt.getTime() + 25 * 60_000);
    return {
      id: makeUuid(25, i + 1),
      title: `专注番茄 #${i + 1}`,
      taskId: taskRows[i % 100]!.id,
      projectId: projectRows[i % projectRows.length]!.id,
      plannedMin: 25,
      durationMin: 25,
      status: i % 15 === 0 ? "aborted" : "completed",
      coinsEarned: i % 15 === 0 ? 0 : 25,
      startedAt,
      endedAt,
    };
  });
  await insertChunks(focusRows, 250, (b) => db.insert(schema.focusSessions).values(b));

  const rewardRows = Array.from({ length: 10 }, (_, i) => ({
    id: makeUuid(26, i + 1),
    title: i === 0 ? "测试奖励兑换" : `休息奖励 #${i + 1}`,
    costCoins: 50 + i * 25,
    redeemedCount: i,
    archived: false,
  }));
  await db.insert(schema.shopRewards).values(rewardRows);

  const ledgerRows = Array.from({ length: 450 }, (_, i) => {
    const isRedeem = i % 5 === 0;
    const offset = i < 25 ? june2026StartOffset + (i % 28) : Math.floor(rand() * totalDays);
    const createdAt = tsFromDayOffset(baseMs, offset, 16, i % 60);
    return {
      id: makeUuid(27, i + 1),
      delta: isRedeem ? -50 : 25,
      reason: isRedeem ? "兑换奖励" : "完成番茄钟",
      sourceType: isRedeem ? "shop_redeem" : "focus",
      createdAt,
    };
  });
  await insertChunks(ledgerRows, 300, (b) => db.insert(schema.coinLedger).values(b));

  return round((performance.now() - t0) / 1000, 2);
}

function getBuildFirstLoadJsMap() {
  const appManifestPath = path.resolve(process.cwd(), ".next/app-build-manifest.json");
  const buildManifestPath = path.resolve(process.cwd(), ".next/build-manifest.json");
  if (!fs.existsSync(appManifestPath) || !fs.existsSync(buildManifestPath)) {
    return null;
  }
  const appManifest = JSON.parse(fs.readFileSync(appManifestPath, "utf8")) as {
    pages: Record<string, string[]>;
  };
  const buildManifest = JSON.parse(fs.readFileSync(buildManifestPath, "utf8")) as {
    rootMainFiles: string[];
  };
  const rootFiles = buildManifest.rootMainFiles ?? [];
  const gzSizeCache = new Map<string, number>();

  const chunkGzKb = (relPath: string): number => {
    if (gzSizeCache.has(relPath)) return gzSizeCache.get(relPath)!;
    const full = path.resolve(process.cwd(), ".next", relPath);
    if (!fs.existsSync(full) || !relPath.endsWith(".js")) {
      gzSizeCache.set(relPath, 0);
      return 0;
    }
    const buf = fs.readFileSync(full);
    const gz = zlib.gzipSync(buf).length / 1000;
    gzSizeCache.set(relPath, gz);
    return gz;
  };

  const sumUniqueChunks = (chunks: string[]) => {
    let total = 0;
    for (const c of new Set(chunks)) {
      total += chunkGzKb(c);
    }
    return round(total, 1);
  };

  const rootKb = sumUniqueChunks(rootFiles);
  const layoutChunks = appManifest.pages["/(main)/layout"] ?? [];
  const sharedMainKb = sumUniqueChunks([...rootFiles, ...layoutChunks]);

  const routeMap: Record<string, string> = {
    "/": "/(main)/page",
    "/calendar": "/(main)/calendar/page",
    "/memos": "/(main)/memos/page",
    "/tasks": "/(main)/tasks/page",
    "/archive/games": "/(main)/archive/games/page",
    "/archive/stats": "/(main)/archive/stats/page",
    "/settings": "/(main)/settings/page",
    "/habits": "/(main)/habits/page",
    "/finance": "/(main)/finance/page",
    "/focus": "/(main)/focus/page",
    "/assets": "/(main)/assets/page",
  };

  const routes: Record<string, { firstLoadUnionKb: number; routeOnlyKb: number }> = {};
  for (const [route, manifestKey] of Object.entries(routeMap)) {
    const pageChunks = appManifest.pages[manifestKey] ?? [];
    const unionKb = sumUniqueChunks([...rootFiles, ...layoutChunks, ...pageChunks]);
    const layoutSet = new Set([...rootFiles, ...layoutChunks]);
    const routeOnlyKb = sumUniqueChunks(pageChunks.filter((c) => !layoutSet.has(c)));
    routes[route] = { firstLoadUnionKb: unionKb, routeOnlyKb };
  }

  return { rootMainKb: rootKb, sharedMainLayoutUnionKb: sharedMainKb, routes };
}

function readNodeRssMb(pid: number): { workingSetMb: number; peakWorkingSetMb: number } | null {
  try {
    const out = execSync(
      `powershell -NoProfile -Command "$p = Get-Process -Id ${pid} -ErrorAction Stop; Write-Output ($p.WorkingSet64.ToString() + ',' + $p.PeakWorkingSet64.ToString())"`,
      { encoding: "utf8", timeout: 5000 },
    ).trim();
    const [ws, peak] = out.split(",").map(Number);
    if (Number.isFinite(ws) && Number.isFinite(peak)) {
      return {
        workingSetMb: round(ws! / (1024 * 1024), 1),
        peakWorkingSetMb: round(peak! / (1024 * 1024), 1),
      };
    }
  } catch {
    // ignore
  }
  return null;
}

function parseExplainOutput(lines: string[]) {
  const fullText = lines.join("\n");
  let executionTimeMs: number | null = null;
  let planningTimeMs: number | null = null;
  let sharedHit = 0;
  let sharedRead = 0;
  const seqScans: string[] = [];
  const indexScans: string[] = [];

  for (const line of lines) {
    const execMatch = line.match(/Execution Time:\s*([0-9.]+)\s*ms/i);
    if (execMatch) executionTimeMs = Number(execMatch[1]);
    const planMatch = line.match(/Planning Time:\s*([0-9.]+)\s*ms/i);
    if (planMatch) planningTimeMs = Number(planMatch[1]);
    const seqMatch = line.match(/Seq Scan on\s+([^\s(]+)/i);
    if (seqMatch) seqScans.push(seqMatch[1]!);
    const idxMatch = line.match(/(Index(?: Only)? Scan|Bitmap (?:Index|Heap) Scan)(?: using [^\s]+)? on\s+([^\s(]+)/i);
    if (idxMatch) indexScans.push(`${idxMatch[1]}:${idxMatch[2]}`);
    const bufMatch = line.match(/Buffers:\s*([^\n]+)/i);
    if (bufMatch && !line.trim().startsWith("Planning:")) {
      const hitM = bufMatch[1]!.match(/hit=(\d+)/);
      const readM = bufMatch[1]!.match(/read=(\d+)/);
      if (hitM) sharedHit += Number(hitM[1]);
      if (readM) sharedRead += Number(readM[1]);
    }
  }

  return {
    executionTimeMs,
    planningTimeMs,
    seqScans,
    indexScans,
    sharedHitTopLevelOrSum: sharedHit,
    sharedReadTopLevelOrSum: sharedRead,
    planHead: fullText.split("\n").slice(0, 12),
  };
}

async function runExplain(pg: PGlite, label: string, sqlStr: string, params: unknown[] = []) {
  const res = await pg.query<{ "QUERY PLAN": string }>(
    `EXPLAIN (ANALYZE, BUFFERS) ${sqlStr}`,
    params,
  );
  const lines = res.rows.map((r) => r["QUERY PLAN"]);
  // Top-level Buffers line is right after root node or indented once
  const rootBufLine = lines.find((l) => /^\s*Buffers:/.test(l)) ?? "";
  const hitM = rootBufLine.match(/hit=(\d+)/);
  const readM = rootBufLine.match(/read=(\d+)/);
  const parsed = parseExplainOutput(lines);
  return {
    label,
    executionTimeMs: parsed.executionTimeMs,
    planningTimeMs: parsed.planningTimeMs,
    seqScans: parsed.seqScans,
    indexScans: parsed.indexScans,
    sharedHit: hitM ? Number(hitM[1]) : parsed.sharedHitTopLevelOrSum,
    sharedRead: readM ? Number(readM[1]) : parsed.sharedReadTopLevelOrSum,
    planLines: lines.slice(0, 10),
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  assertIsolatedDir(opts.benchDir);

  process.env.PGLITE_DATA_DIR = opts.benchDir;
  delete process.env.DATABASE_URL;

  const markerFile = path.join(opts.benchDir, ".seeded-v1");
  if (opts.reseed && fs.existsSync(opts.benchDir)) {
    fs.rmSync(opts.benchDir, { recursive: true, force: true });
  }

  const needsSeed = opts.reseed || !fs.existsSync(markerFile);

  const dbMod = await import("@/db");
  const { getDb, closeDb, schema } = dbMod;
  const db = await getDb();

  let seedDurationSec: number | null = null;
  if (needsSeed) {
    // Ensure empty tables in case partial dir existed
    seedDurationSec = await seedSyntheticDataset(db, schema);
    fs.writeFileSync(markerFile, JSON.stringify({ seededAt: new Date().toISOString(), seedDurationSec }), "utf8");
  }

  const pglite = (globalThis as any).__anonPglite as PGlite;
  await pglite.exec("ANALYZE;");

  // Verify counts
  const rowCountsRes = await pglite.query<{
    items: number;
    entries: number;
    logs: number;
    memos: number;
    tasks: number;
    habit_logs: number;
    finance_transactions: number;
  }>(`SELECT
    (SELECT count(*)::int FROM items) AS items,
    (SELECT count(*)::int FROM entries) AS entries,
    (SELECT count(*)::int FROM logs) AS logs,
    (SELECT count(*)::int FROM memos) AS memos,
    (SELECT count(*)::int FROM tasks) AS tasks,
    (SELECT count(*)::int FROM habit_logs) AS habit_logs,
    (SELECT count(*)::int FROM finance_transactions) AS finance_transactions`);

  // Instrument SQL counting on PGlite instance
  let sqlCounter = 0;
  let maxConcurrent = 0;
  let inFlight = 0;
  const origQuery = pglite.query.bind(pglite);
  const origExec = pglite.exec.bind(pglite);
  (pglite as any).query = async (...args: any[]) => {
    sqlCounter += 1;
    inFlight += 1;
    if (inFlight > maxConcurrent) maxConcurrent = inFlight;
    try {
      return await (origQuery as any)(...args);
    } finally {
      inFlight -= 1;
    }
  };
  (pglite as any).exec = async (...args: any[]) => {
    sqlCounter += 1;
    inFlight += 1;
    if (inFlight > maxConcurrent) maxConcurrent = inFlight;
    try {
      return await (origExec as any)(...args);
    } finally {
      inFlight -= 1;
    }
  };

  // Import app modules after PGLite env is ready
  const [
    dashboardMod,
    lifeCalMod,
    statsMod,
    libraryMod,
    memosMod,
    tasksMod,
    habitsMod,
    financeMod,
    focusMod,
    assetsMod,
    goalsMod,
    settingsMod,
  ] = await Promise.all([
    import("@/lib/dashboard"),
    import("@/lib/life-calendar"),
    import("@/lib/stats"),
    import("@/lib/library"),
    import("@/lib/memos"),
    import("@/lib/tasks"),
    import("@/lib/habits"),
    import("@/lib/finance"),
    import("@/lib/focus"),
    import("@/lib/assets"),
    import("@/lib/goals"),
    import("@/lib/settings"),
  ]);

  async function measureFn(name: string, fn: () => Promise<unknown>, iterations = 10) {
    // 1 warmup
    await fn();
    const times: number[] = [];
    const sqlCounts: number[] = [];
    const concurrencies: number[] = [];
    const heapBefore = process.memoryUsage().heapUsed;

    for (let i = 0; i < iterations; i += 1) {
      sqlCounter = 0;
      maxConcurrent = 0;
      const t0 = performance.now();
      await fn();
      times.push(performance.now() - t0);
      sqlCounts.push(sqlCounter);
      concurrencies.push(maxConcurrent);
    }

    const heapDeltaMb = round((process.memoryUsage().heapUsed - heapBefore) / (1024 * 1024), 2);
    return {
      name,
      ...summarize(times),
      sqlCount: Math.max(...sqlCounts),
      observedInFlightPeak: Math.max(...concurrencies),
      heapDeltaMb,
    };
  }

  console.log("Running Part A: DB Function Benchmarks...");
  const dbBenchmarks = [];
  dbBenchmarks.push(
    await measureFn("MainLayout", async () => {
      await Promise.all([
        statsMod.statusCounts(),
        db.select({ value: count() }).from(schema.tasks).where(inArray(schema.tasks.status, ["todo", "in_progress"])),
        db.select({ value: count() }).from(schema.memos).where(eq(schema.memos.archived, false)),
        settingsMod.getWorkbenchPreferences(),
      ]);
    }),
  );
  dbBenchmarks.push(
    await measureFn("DashboardSnapshot (/)", () => dashboardMod.getDashboardSnapshot(db)),
  );
  dbBenchmarks.push(
    await measureFn("LifeCalendar (/calendar)", () => lifeCalMod.getLifeCalendarMonth("2026-06", db)),
  );
  dbBenchmarks.push(
    await measureFn("MemosPage (/memos)", () =>
      Promise.all([
        memosMod.listMemosWithRelations({ pageSize: 50 }, db),
        memosMod.getMemoStats(db),
      ]),
    ),
  );
  dbBenchmarks.push(
    await measureFn("MemosTagFilter (#读书)", () =>
      memosMod.listMemosWithRelations({ tag: "读书", pageSize: 50 }, db),
    ),
  );
  dbBenchmarks.push(
    await measureFn("MemosSearch (q=测试)", () =>
      memosMod.listMemosWithRelations({ q: "测试", pageSize: 50 }, db),
    ),
  );
  dbBenchmarks.push(
    await measureFn("ArchiveGames (/archive/games)", () =>
      Promise.all([
        libraryMod.listLibrary({ section: "games", pageSize: 48 }),
        libraryMod.libraryFacets("games"),
      ]),
    ),
  );
  dbBenchmarks.push(
    await measureFn("ArchiveStats (/archive/stats)", () =>
      Promise.all([
        statsMod.overviewStats(2026),
        statsMod.monthlyCompletions(2026),
        statsMod.monthlyActivity(2026),
        statsMod.ratingDistribution(),
        statsMod.genreDistribution(8),
        statsMod.decadeDistribution(),
        statsMod.countryDistribution(8),
        statsMod.gameStats(2026),
        statsMod.readingStats(2026),
        statsMod.activityHeatmap(2026),
        statsMod.topRated(2026, 10),
        statsMod.activityYearTotals(2026),
      ]),
    ),
  );
  dbBenchmarks.push(
    await measureFn("TasksPage (/tasks)", () =>
      Promise.all([
        tasksMod.listTasksWithSubtasks({}, db),
        goalsMod.listProjectsWithStats({}, db),
        goalsMod.listGoalsWithDetails({}, db),
      ]),
    ),
  );
  dbBenchmarks.push(
    await measureFn("HabitsPage (/habits)", () =>
      Promise.all([
        habitsMod.listHabitsWithProgress({ includeArchived: true }, db),
        habitsMod.getHabitOverviewStats(undefined, db),
      ]),
    ),
  );
  dbBenchmarks.push(
    await measureFn("FinancePage (/finance)", () =>
      Promise.all([
        financeMod.listFinanceTransactions({ month: "2026-06" }, db),
        financeMod.getFinanceSummary("2026-06", db),
      ]),
    ),
  );
  dbBenchmarks.push(
    await measureFn("FocusPage (/focus)", () => focusMod.getFocusOverview(undefined, db)),
  );
  dbBenchmarks.push(
    await measureFn("AssetsPage (/assets)", () =>
      Promise.all([
        assetsMod.listAssetsWithMetrics(undefined, db),
        assetsMod.getAssetsSummary(undefined, db),
      ]),
    ),
  );

  // Restore raw query/exec before EXPLAIN so EXPLAIN doesn't pollute anything
  pglite.query = origQuery;
  pglite.exec = origExec;

  console.log("Running EXPLAIN (ANALYZE, BUFFERS) on 8 representative patterns...");
  const explainResults = [
    await runExplain(
      pglite,
      "1. logs non-sargable extract(year)",
      `SELECT count(*), coalesce(sum(duration_min), 0)::int FROM logs WHERE extract(year from (occurred_at AT TIME ZONE 'Asia/Shanghai')) = $1`,
      [2026],
    ),
    await runExplain(
      pglite,
      "2. entries JOIN items extract(year from finished_at)",
      `SELECT items.type, count(*) FROM entries INNER JOIN items ON items.id = entries.item_id WHERE entries.status = 'completed' AND entries.finished_at IS NOT NULL AND extract(year from entries.finished_at) = $1 GROUP BY items.type`,
      [2026],
    ),
    await runExplain(
      pglite,
      "3a. memos content ILIKE '%测试%' (hit)",
      `SELECT id, created_at FROM memos WHERE archived = false AND content ILIKE $1 ORDER BY pinned DESC, created_at DESC LIMIT 50`,
      ["%测试%"],
    ),
    await runExplain(
      pglite,
      "3b. memos content ILIKE '%不存在xyz999%' (miss)",
      `SELECT id, created_at FROM memos WHERE archived = false AND content ILIKE $1 ORDER BY pinned DESC, created_at DESC LIMIT 50`,
      ["%不存在xyz999%"],
    ),
    await runExplain(
      pglite,
      "4. memos tag prefix ANY + EXISTS unnest",
      `SELECT id, created_at FROM memos WHERE archived = false AND ($1 = ANY(tags) OR EXISTS (SELECT 1 FROM unnest(tags) AS t WHERE t LIKE $2)) ORDER BY pinned DESC, created_at DESC LIMIT 50`,
      ["读书", "读书/%"],
    ),
    await runExplain(
      pglite,
      "5. memos getMemoStats full scan",
      `SELECT tags, created_at FROM memos WHERE archived = false`,
    ),
    await runExplain(
      pglite,
      "6. tasks non-sargable coalesce date window",
      `SELECT * FROM tasks WHERE coalesce(due_date, start_date) >= $1 AND coalesce(start_date, due_date) <= $2 ORDER BY sort_order ASC, due_date ASC`,
      ["2026-06-01", "2026-06-30"],
    ),
    await runExplain(
      pglite,
      "7. documents archived=false ORDER BY updated_at DESC",
      `SELECT id, title, category, updated_at FROM documents WHERE archived = false ORDER BY updated_at DESC LIMIT 5`,
    ),
    await runExplain(
      pglite,
      "8. reviews created_at range",
      `SELECT id, entry_id, title, created_at FROM reviews WHERE created_at >= $1 AND created_at <= $2`,
      [new Date("2026-05-31T00:00:00Z"), new Date("2026-07-07T00:00:00Z")],
    ),
  ];

  // Release PGlite lock completely before launching next start
  await closeDb();

  let e2eResults: any = null;
  if (!opts.skipE2e) {
    console.log("Running Part B: Production Next Server + Playwright E2E...");
    const nextBin = path.resolve(process.cwd(), "node_modules/next/dist/bin/next");
    if (!fs.existsSync(path.resolve(process.cwd(), ".next/BUILD_ID"))) {
      throw new Error(".next/BUILD_ID missing — build project before running E2E benchmark.");
    }

    const serverEnv: NodeJS.ProcessEnv = {
      ...process.env,
      PGLITE_DATA_DIR: opts.benchDir,
      PORT: "3105",
      NODE_ENV: "production",
    };
    delete serverEnv.DATABASE_URL;

    const child = spawn(process.execPath, [nextBin, "start", "-p", "3105", "-H", "127.0.0.1"], {
      cwd: process.cwd(),
      env: serverEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });

    const serverLogs: string[] = [];
    child.stdout?.on("data", (d) => serverLogs.push(String(d)));
    child.stderr?.on("data", (d) => serverLogs.push(String(d)));

    try {
      const base = "http://127.0.0.1:3105";
      let ready = false;
      for (let i = 0; i < 60; i += 1) {
        try {
          const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(1000) });
          if (res.ok) {
            ready = true;
            break;
          }
        } catch {
          // retry
        }
        await new Promise((r) => setTimeout(r, 500));
      }
      if (!ready) {
        throw new Error(`next start failed to become healthy:\n${serverLogs.join("")}`);
      }

      const rssBefore = child.pid ? readNodeRssMb(child.pid) : null;

      const executablePath = process.env.BROWSER_PATH;
      const browser = await chromium.launch(
        executablePath ? { executablePath, headless: true } : { channel: "msedge", headless: true },
      );

      try {
        const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "zh-CN" });
        const page = await context.newPage();

        await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
        await page.fill('input[type="password"]', process.env.ADMIN_PASSWORD ?? "anonlife");
        await page.click('button[type="submit"]');
        await page.waitForURL((url) => url.pathname === "/", { timeout: 20000 });

        // 1. Authenticated Server HTTP TTFB
        const httpTargets = [
          "/",
          "/calendar",
          "/memos",
          "/tasks",
          "/archive/games",
          "/archive/stats",
          "/settings",
          "/habits",
          "/finance",
          "/focus",
          "/assets",
          "/api/workbench/search?q=",
          "/api/workbench/search?q=%E6%B5%8B%E8%AF%95",
          "/api/workbench/search?q=%E4%B8%8D%E5%AD%98%E5%9C%A8xyz999",
          "/api/life-calendar?month=2026-06",
          "/api/memos?pageSize=50",
        ];

        const httpTtfb: Record<string, any> = {};
        for (const target of httpTargets) {
          // warmup
          const warmRes = await context.request.get(`${base}${target}`);
          if (warmRes.status() !== 200) {
            throw new Error(`Unexpected status ${warmRes.status()} for ${target}`);
          }
          await warmRes.body();

          const samples: number[] = [];
          for (let i = 0; i < 10; i += 1) {
            const t0 = performance.now();
            const r = await context.request.get(`${base}${target}`);
            await r.body();
            samples.push(performance.now() - t0);
          }
          httpTtfb[target] = summarize(samples);
        }

        // 2. Real Browser Navigation Timing & LCP
        const navRoutes = ["/", "/calendar", "/memos", "/tasks", "/archive/games", "/archive/stats", "/settings"];
        const browserMetrics: Record<string, any> = {};
        for (const route of navRoutes) {
          const dclSamples: number[] = [];
          const loadSamples: number[] = [];
          const lcpSamples: number[] = [];
          const ttfbNavSamples: number[] = [];

          for (let i = 0; i < 5; i += 1) {
            await page.addInitScript(() => {
              (window as any).__perfLcp = 0;
              try {
                const po = new PerformanceObserver((list) => {
                  const entries = list.getEntries();
                  const last = entries[entries.length - 1];
                  if (last) (window as any).__perfLcp = last.startTime;
                });
                po.observe({ type: "largest-contentful-paint", buffered: true });
              } catch {
                // ignore
              }
            });
            await page.goto(`${base}${route}`, { waitUntil: "load" });
            await page.waitForTimeout(200);
            const metrics = await page.evaluate(() => {
              const nav = window.performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
              return {
                ttfb: nav ? nav.responseStart - nav.requestStart : 0,
                dcl: nav ? nav.domContentLoadedEventEnd - nav.requestStart : 0,
                load: nav ? nav.loadEventEnd - nav.requestStart : 0,
                lcp: (window as any).__perfLcp || (nav ? nav.domContentLoadedEventEnd - nav.requestStart : 0),
              };
            });
            ttfbNavSamples.push(metrics.ttfb);
            dclSamples.push(metrics.dcl);
            loadSamples.push(metrics.load);
            lcpSamples.push(metrics.lcp);
          }

          browserMetrics[route] = {
            navTtfb: summarize(ttfbNavSamples),
            dcl: summarize(dclSamples),
            load: summarize(loadSamples),
            lcp: summarize(lcpSamples),
          };
        }

        // 3. Interaction Latency (Input/Click to double-rAF paint)
        const interactions: Record<string, any> = {};

        // 3a. /memos search typing latency
        await page.goto(`${base}/memos`, { waitUntil: "load" });
        await page.waitForTimeout(300);
        const searchInput = page.locator('input[placeholder="搜索闪念…"]');
        await searchInput.click();
        const typeDelays: number[] = [];
        for (const ch of ["测", "试", "记", "录"]) {
          const t0 = performance.now();
          await page.keyboard.type(ch);
          await page.evaluate(
            () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
          );
          typeDelays.push(performance.now() - t0);
        }
        interactions.memosKeystrokePaint = summarize(typeDelays);

        // 3b. /calendar next month & cell click
        await page.goto(`${base}/calendar`, { waitUntil: "load" });
        await page.waitForTimeout(300);
        const calClickDelays: number[] = [];
        const dayCells = page.locator("div.grid.grid-cols-7 > button");
        for (let i = 0; i < 6; i += 1) {
          const t0 = performance.now();
          await dayCells.nth(8 + i).click();
          await page.evaluate(
            () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
          );
          calClickDelays.push(performance.now() - t0);
        }
        interactions.calendarDaySelectPaint = summarize(calClickDelays);

        const nextBtn = page.locator('button[aria-label="下一个月"]');
        const monthResP = page.waitForResponse((r) => r.url().includes("/api/life-calendar"));
        const tMonth0 = performance.now();
        await nextBtn.click();
        await monthResP;
        await page.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        interactions.calendarSwitchMonthMs = round(performance.now() - tMonth0);

        // 3c. Ctrl+K Command Palette open + search
        const tPalette0 = performance.now();
        await page.keyboard.press("Control+k");
        const paletteInput = page.locator('input[placeholder*="搜索"]');
        await paletteInput.waitFor({ state: "visible", timeout: 5000 });
        await page.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        interactions.commandPaletteOpenMs = round(performance.now() - tPalette0);

        const searchResP = page.waitForResponse((r) => r.url().includes("/api/workbench/search"));
        const tCmdSearch0 = performance.now();
        await paletteInput.fill("测试");
        await searchResP;
        await page.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        interactions.commandPaletteSearchMs = round(performance.now() - tCmdSearch0);

        const rssAfter = child.pid ? readNodeRssMb(child.pid) : null;

        e2eResults = {
          bundle: getBuildFirstLoadJsMap(),
          rssBeforeMb: rssBefore,
          rssAfterMb: rssAfter,
          httpTtfb,
          browserMetrics,
          interactions,
        };
      } finally {
        await browser.close();
      }
    } finally {
      if (!child.killed) {
        child.kill("SIGTERM");
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            child.kill("SIGKILL");
            resolve();
          }, 5000);
          child.once("exit", () => {
            clearTimeout(timer);
            resolve();
          });
        });
      }
    }
  }

  let experiments: any = null;
  if (!opts.skipExperiments) {
    console.log("Running Part C: Isolated A/B Micro-Experiments on cloned copy...");
    const expDir = path.join(os.tmpdir(), "anno-life-perf-exp-v1");
    if (fs.existsSync(expDir)) fs.rmSync(expDir, { recursive: true, force: true });
    fs.cpSync(opts.benchDir, expDir, { recursive: true });

    const expPg = new PGlite(expDir, { extensions: { pg_trgm } });
    try {
      const timeSql = async (fn: () => Promise<unknown>, runs = 10) => {
        await fn();
        const times: number[] = [];
        for (let i = 0; i < runs; i += 1) {
          const t0 = performance.now();
          await fn();
          times.push(performance.now() - t0);
        }
        return summarize(times);
      };

      // Exp 1: pg_trgm GIN vs Seq Scan + Write Amplification
      const exp1BeforeHit = await timeSql(() =>
        expPg.query(
          `SELECT id FROM memos WHERE archived = false AND content ILIKE $1 ORDER BY pinned DESC, created_at DESC LIMIT 50`,
          ["%测试%"],
        ),
      );
      const exp1BeforeMiss = await timeSql(() =>
        expPg.query(
          `SELECT id FROM memos WHERE archived = false AND content ILIKE $1 ORDER BY pinned DESC, created_at DESC LIMIT 50`,
          ["%不存在xyz999%"],
        ),
      );
      const exp1ExplainBefore = await runExplain(
        expPg,
        "exp1_before_miss",
        `SELECT id FROM memos WHERE archived = false AND content ILIKE $1 ORDER BY pinned DESC, created_at DESC LIMIT 50`,
        ["%不存在xyz999%"],
      );

      // Measure write amplification BEFORE GIN indexes (100 inserts)
      const insert100Memos = async (batchTag: number) => {
        await expPg.exec("BEGIN;");
        for (let i = 0; i < 100; i += 1) {
          await expPg.query(
            `INSERT INTO memos (id, content, tags, pinned, archived) VALUES ($1, $2, $3, false, false)`,
            [
              makeUuid(batchTag, i + 1),
              `实验写入性能评测记录 #${i + 1} 包含 #读书/技术 与更多搜索内容测试文本`,
              ["读书/技术", "实验"],
            ],
          );
        }
        await expPg.exec("COMMIT;");
      };
      const tWriteBefore0 = performance.now();
      await insert100Memos(90);
      const write100BeforeMs = round(performance.now() - tWriteBefore0);

      await expPg.exec(`
        CREATE EXTENSION IF NOT EXISTS pg_trgm;
        CREATE INDEX IF NOT EXISTS memos_content_trgm_idx ON memos USING gin (content gin_trgm_ops);
        CREATE INDEX IF NOT EXISTS memos_tags_gin_idx ON memos USING gin (tags);
        CREATE INDEX IF NOT EXISTS memos_archived_created_idx ON memos (archived, created_at DESC);
        CREATE INDEX IF NOT EXISTS items_title_trgm_idx ON items USING gin (title gin_trgm_ops);
        ANALYZE memos;
        ANALYZE items;
      `);

      const exp1AfterHit = await timeSql(() =>
        expPg.query(
          `SELECT id FROM memos WHERE archived = false AND content ILIKE $1 ORDER BY pinned DESC, created_at DESC LIMIT 50`,
          ["%测试%"],
        ),
      );
      const exp1AfterMiss = await timeSql(() =>
        expPg.query(
          `SELECT id FROM memos WHERE archived = false AND content ILIKE $1 ORDER BY pinned DESC, created_at DESC LIMIT 50`,
          ["%不存在xyz999%"],
        ),
      );
      const exp1ExplainAfter = await runExplain(
        expPg,
        "exp1_after_miss",
        `SELECT id FROM memos WHERE archived = false AND content ILIKE $1 ORDER BY pinned DESC, created_at DESC LIMIT 50`,
        ["%不存在xyz999%"],
      );

      const tWriteAfter0 = performance.now();
      await insert100Memos(91);
      const write100AfterMs = round(performance.now() - tWriteAfter0);

      // Exp 2: stats.ts sargable UTC range + single-scan FILTER
      const exp2LogsBefore = await timeSql(async () => {
        await expPg.query(
          `SELECT count(*), coalesce(sum(duration_min), 0)::int FROM logs WHERE extract(year from (occurred_at AT TIME ZONE 'Asia/Shanghai')) = 2026`,
        );
        await expPg.query(
          `SELECT extract(month from (occurred_at AT TIME ZONE 'Asia/Shanghai'))::int AS m, coalesce(sum(duration_min),0)::int, count(*) FROM logs WHERE extract(year from (occurred_at AT TIME ZONE 'Asia/Shanghai')) = 2026 GROUP BY 1`,
        );
        await expPg.query(
          `SELECT to_char(occurred_at AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS d, count(*), coalesce(sum(duration_min),0)::int FROM logs WHERE extract(year from (occurred_at AT TIME ZONE 'Asia/Shanghai')) = 2026 GROUP BY 1 ORDER BY 1`,
        );
        await expPg.query(
          `SELECT count(*), coalesce(sum(duration_min), 0)::int FROM logs WHERE extract(year from (occurred_at AT TIME ZONE 'Asia/Shanghai')) = 2026`,
        );
      });

      const exp2LogsAfter = await timeSql(async () => {
        const res = await expPg.query(
          `SELECT to_char(occurred_at AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS d, count(*)::int AS c, coalesce(sum(duration_min), 0)::int AS m FROM logs WHERE occurred_at >= '2025-12-31T16:00:00Z'::timestamptz AND occurred_at < '2026-12-31T16:00:00Z'::timestamptz GROUP BY 1 ORDER BY 1`,
        );
        let total = 0;
        for (const r of res.rows as any[]) total += r.c;
        return total;
      });
      const exp2ExplainLogsAfter = await runExplain(
        expPg,
        "exp2_logs_sargable",
        `SELECT to_char(occurred_at AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS d, count(*)::int AS c, coalesce(sum(duration_min), 0)::int AS m FROM logs WHERE occurred_at >= '2025-12-31T16:00:00Z'::timestamptz AND occurred_at < '2026-12-31T16:00:00Z'::timestamptz GROUP BY 1 ORDER BY 1`,
      );

      const exp2OverviewBefore = await timeSql(async () => {
        await expPg.query(
          `SELECT i.type, count(*) FROM entries e INNER JOIN items i ON i.id = e.item_id GROUP BY i.type`,
        );
        await expPg.query(
          `SELECT i.type, count(*) FROM entries e INNER JOIN items i ON i.id = e.item_id WHERE e.status = 'completed' GROUP BY i.type`,
        );
        await expPg.query(
          `SELECT i.type, count(*) FROM entries e INNER JOIN items i ON i.id = e.item_id WHERE e.status = 'completed' AND e.finished_at IS NOT NULL AND extract(year from e.finished_at) = 2026 GROUP BY i.type`,
        );
        await Promise.all([
          expPg.query(`SELECT coalesce(sum(total_time_min), 0)::int FROM entries`),
          expPg.query(`SELECT avg(rating)::float8 FROM entries WHERE rating IS NOT NULL`),
        ]);
      });

      await expPg.exec(`CREATE INDEX IF NOT EXISTS entries_status_finished_idx ON entries (status, finished_at); ANALYZE entries;`);
      const exp2OverviewAfter = await timeSql(async () => {
        await expPg.query(`
          SELECT
            i.type,
            count(*)::int AS total,
            count(*) FILTER (WHERE e.status = 'completed')::int AS completed,
            count(*) FILTER (WHERE e.status = 'completed' AND e.finished_at >= '2026-01-01' AND e.finished_at <= '2026-12-31')::int AS completed_year,
            coalesce(sum(e.total_time_min), 0)::int AS total_time_min,
            count(e.rating)::int AS rating_count,
            coalesce(sum(e.rating), 0)::float8 AS rating_sum
          FROM entries e
          INNER JOIN items i ON i.id = e.item_id
          GROUP BY i.type
        `);
      });

      // Exp 3: getMemoStats full scan vs SQL aggregation + GIN tag filter
      const exp3StatsBefore = await timeSql(async () => {
        const [a, b] = await Promise.all([
          expPg.query(`SELECT tags, created_at FROM memos WHERE archived = false`),
          expPg.query(`SELECT count(*)::int FROM memos WHERE archived = true`),
        ]);
        const tm = new Map<string, number>();
        for (const r of a.rows as any[]) {
          for (const t of r.tags ?? []) tm.set(t, (tm.get(t) ?? 0) + 1);
        }
        return [tm.size, b.rows[0]];
      });

      const exp3StatsAfter = await timeSql(async () => {
        await Promise.all([
          expPg.query(`
            SELECT
              count(*) FILTER (WHERE archived = false)::int AS total,
              count(*) FILTER (WHERE archived = true)::int AS archived
            FROM memos
          `),
          expPg.query(`
            SELECT tag, count(*)::int AS c
            FROM memos, unnest(tags) AS tag
            WHERE archived = false
            GROUP BY 1
            ORDER BY 2 DESC
          `),
          expPg.query(`
            SELECT to_char(created_at AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS day, count(*)::int AS c
            FROM memos
            WHERE archived = false AND created_at >= (now() - interval '90 days')
            GROUP BY 1
          `),
        ]);
      });

      const exp3TagFilterCurrent = await timeSql(() =>
        expPg.query(
          `SELECT id FROM memos WHERE archived = false AND ('读书' = ANY(tags) OR EXISTS (SELECT 1 FROM unnest(tags) t WHERE t LIKE '读书/%')) ORDER BY pinned DESC, created_at DESC LIMIT 50`,
        ),
      );
      const exp3TagFilterGinExact = await timeSql(() =>
        expPg.query(
          `SELECT id FROM memos WHERE archived = false AND tags @> ARRAY['读书']::text[] ORDER BY pinned DESC, created_at DESC LIMIT 50`,
        ),
      );
      const exp3ExplainTagGin = await runExplain(
        expPg,
        "exp3_tag_gin_contains",
        `SELECT id FROM memos WHERE archived = false AND tags @> ARRAY['读书']::text[] ORDER BY pinned DESC, created_at DESC LIMIT 50`,
      );

      // Exp 4: inProgressEntries loop vs single CTE
      const exp4Before = await timeSql(async () => {
        for (const types of [
          ["game"],
          ["movie", "tv", "documentary"],
          ["anime_series", "anime_movie"],
          ["book", "light_novel", "essay", "knowledge", "comic"],
        ]) {
          const rows = await expPg.query(
            `SELECT e.id AS entry_id, i.id AS item_id FROM entries e INNER JOIN items i ON i.id = e.item_id WHERE i.type = ANY($1::media_type[]) AND e.status = 'in_progress' ORDER BY e.updated_at DESC LIMIT 3`,
            [types],
          );
          const ids = rows.rows.map((r: any) => r.item_id);
          if (ids.length) {
            await Promise.all([
              expPg.query(`SELECT * FROM video_details WHERE item_id = ANY($1::uuid[])`, [ids]),
              expPg.query(`SELECT * FROM book_details WHERE item_id = ANY($1::uuid[])`, [ids]),
              expPg.query(`SELECT * FROM game_details WHERE item_id = ANY($1::uuid[])`, [ids]),
            ]);
          }
        }
      });

      await expPg.exec(`CREATE INDEX IF NOT EXISTS entries_status_updated_idx ON entries (status, updated_at DESC); ANALYZE entries;`);
      const exp4After = await timeSql(() =>
        expPg.query(`
          WITH ranked AS (
            SELECT
              e.*,
              i.type AS item_type, i.title, i.cover_url, i.cover_local, i.year, i.genres,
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
          SELECT r.*, gd.platforms, vd.episodes_count, bd.page_count
          FROM ranked r
          LEFT JOIN game_details gd ON gd.item_id = r.item_id AND r.section_key = 'games'
          LEFT JOIN video_details vd ON vd.item_id = r.item_id AND r.section_key IN ('movies', 'anime')
          LEFT JOIN book_details bd ON bd.item_id = r.item_id AND r.section_key = 'books'
          WHERE r.rn <= 3
          ORDER BY r.section_key, r.rn
        `),
      );

      // Exp 5: Finance summary full-year row pull vs SQL GROUP BY + Life Calendar range indexes
      const exp5FinanceBefore = await timeSql(() =>
        expPg.query(
          `SELECT * FROM finance_transactions WHERE occurred_on >= '2026-01-01' AND occurred_on <= '2026-12-31'`,
        ),
      );
      const exp5FinanceAfter = await timeSql(() =>
        Promise.all([
          expPg.query(
            `SELECT substr(occurred_on::text, 1, 7) AS month, tx_type, coalesce(sum(amount_cents), 0)::bigint AS total FROM finance_transactions WHERE occurred_on >= '2026-01-01' AND occurred_on <= '2026-12-31' AND tx_type <> 'transfer' GROUP BY 1, 2`,
          ),
          expPg.query(
            `SELECT category, coalesce(sum(amount_cents), 0)::bigint AS total FROM finance_transactions WHERE occurred_on >= '2026-06-01' AND occurred_on <= '2026-06-30' AND tx_type = 'expense' GROUP BY 1`,
          ),
        ]),
      );

      const exp5CalQueries = () =>
        Promise.all([
          expPg.query(`SELECT id, entry_id, title, created_at FROM reviews WHERE created_at >= '2026-05-31T00:00:00Z' AND created_at <= '2026-07-07T00:00:00Z'`),
          expPg.query(`SELECT id, started_at, finished_at FROM entries WHERE (started_at >= '2026-06-01' AND started_at <= '2026-07-05') OR (finished_at >= '2026-06-01' AND finished_at <= '2026-07-05')`),
          expPg.query(`SELECT id, title, updated_at FROM documents WHERE archived = false AND updated_at >= '2026-05-31T00:00:00Z' AND updated_at <= '2026-07-07T00:00:00Z'`),
          expPg.query(`SELECT id, updated_at FROM periodic_reviews WHERE updated_at >= '2026-05-31T00:00:00Z' AND updated_at <= '2026-07-07T00:00:00Z'`),
          expPg.query(`SELECT id, created_at FROM memos WHERE archived = false AND created_at >= '2026-05-31T00:00:00Z' AND created_at <= '2026-07-07T00:00:00Z'`),
        ]);
      const exp5CalBefore = await timeSql(exp5CalQueries);

      await expPg.exec(`
        CREATE INDEX IF NOT EXISTS reviews_created_idx ON reviews (created_at);
        CREATE INDEX IF NOT EXISTS entries_started_idx ON entries (started_at);
        CREATE INDEX IF NOT EXISTS entries_finished_idx ON entries (finished_at);
        CREATE INDEX IF NOT EXISTS documents_archived_updated_idx ON documents (archived, updated_at DESC);
        CREATE INDEX IF NOT EXISTS periodic_reviews_updated_idx ON periodic_reviews (updated_at);
        ANALYZE reviews; ANALYZE entries; ANALYZE documents; ANALYZE periodic_reviews; ANALYZE memos;
      `);
      const exp5CalAfter = await timeSql(exp5CalQueries);

      experiments = {
        exp1_trgm: {
          beforeHit: exp1BeforeHit,
          afterHit: exp1AfterHit,
          beforeMiss: exp1BeforeMiss,
          afterMiss: exp1AfterMiss,
          write100MemosBeforeMs: write100BeforeMs,
          write100MemosAfterMs: write100AfterMs,
          explainBeforeMiss: exp1ExplainBefore,
          explainAfterMiss: exp1ExplainAfter,
        },
        exp2_stats_sql: {
          logs4QueriesBefore: exp2LogsBefore,
          logsSingleSargableAfter: exp2LogsAfter,
          explainLogsAfter: exp2ExplainLogsAfter,
          overviewBefore: exp2OverviewBefore,
          overviewSingleFilterAfter: exp2OverviewAfter,
        },
        exp3_memos_stats_and_tags: {
          memoStatsNodeBefore: exp3StatsBefore,
          memoStatsSqlAfter: exp3StatsAfter,
          tagFilterCurrent: exp3TagFilterCurrent,
          tagFilterGinExact: exp3TagFilterGinExact,
          explainTagGin: exp3ExplainTagGin,
        },
        exp4_in_progress_cte: {
          loopBefore: exp4Before,
          singleCteAfter: exp4After,
        },
        exp5_finance_and_calendar: {
          financeFullPullBefore: exp5FinanceBefore,
          financeGroupByAfter: exp5FinanceAfter,
          cal5QueriesBefore: exp5CalBefore,
          cal5QueriesIndexedAfter: exp5CalAfter,
        },
      };
    } finally {
      await expPg.close();
      if (fs.existsSync(expDir)) fs.rmSync(expDir, { recursive: true, force: true });
    }
  }

  const output = {
    generatedAt: new Date().toISOString(),
    benchDir: opts.benchDir,
    seedDurationSec,
    rowCounts: rowCountsRes.rows[0],
    dbBenchmarks,
    explainResults,
    e2eResults,
    experiments,
  };

  fs.mkdirSync(path.dirname(opts.outPath), { recursive: true });
  fs.writeFileSync(opts.outPath, JSON.stringify(output, null, 2), "utf8");
  console.log(`\nBenchmark complete! Saved full report JSON to:\n${opts.outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
