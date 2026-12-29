import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
import { closeDb, getDb } from "@/db";
import { deleteSetting, getSetting, getWorkbenchPreferences, setSettings } from "./settings";
import { getMemoStats } from "./memos";
import { updateTaskAndHandleRecurrence } from "./tasks";
import { getFinanceSummary } from "./finance";
import { getFocusSummary } from "./focus";
import { getLifeCalendarMonth } from "./life-calendar";
import { inProgressEntries, libraryFacets } from "./library";
import { activityYearTotals, gameStats, overviewStats, readingStats, statusCounts } from "./stats";
import {
  getPerfBucket,
  getOrLoadPageSnapshot,
  invalidateArchiveCaches,
  invalidateMemoCountsCache,
  invalidateTaskCountsCache,
  isMutatingSql,
  resetPerfCachesForDb,
} from "./perf-cache";
import { listActiveGoalOptions, listActiveProjectOptions } from "./goals";

describe("performance caches RYOW & consolidated SQL parity", () => {
  let tmpDir: string;

  beforeAll(async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    tmpDir = path.join(os.tmpdir(), `anno-life-perf-cache-test-${Date.now()}`);
    await closeDb();
    delete process.env.DATABASE_URL;
    process.env.PGLITE_DATA_DIR = tmpDir;
    const db = await getDb();
    void db;
  });

  afterAll(async () => {
    await closeDb();
    const fs = await import("node:fs");
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("maintains strict Read-Your-Own-Writes for settings, archive counts, tasks and memo counts", async () => {
    const db = await getDb();
    const bucket = getPerfBucket(db, true);

    // 1. Settings RYOW
    await setSettings({ "app.displayName": "Cache Initial" });
    expect(await getSetting("app.displayName", "Anon Life")).toBe("Cache Initial");
    expect(bucket.allSettings?.get("app.displayName")).toBe("Cache Initial");

    await setSettings({ "app.displayName": "Cache Updated" });
    expect(await getSetting("app.displayName", "Anon Life")).toBe("Cache Updated");

    await deleteSetting("app.displayName");
    expect(await getSetting("app.displayName", "Anon Life")).toBe("Anon Life");
    expect((await getWorkbenchPreferences()).displayName).toBe("Anon Life");

    // 2. Archive statusCounts & libraryFacets RYOW invalidation
    const [item1] = await db
      .insert(schema.items)
      .values({ type: "game", title: "Cache Game 1", year: 2025, genres: ["RPG"] })
      .returning();
    const [entry1] = await db
      .insert(schema.entries)
      .values({ itemId: item1.id, status: "in_progress", rating: "8.5" })
      .returning();
    invalidateArchiveCaches(db);

    const counts1 = await statusCounts();
    expect(counts1.games.in_progress).toBe(1);
    const facets1 = await libraryFacets("games");
    expect(facets1.years).toContain(2025);

    // Mutate to completed + new year 2026 and invalidate
    await db.update(schema.entries).set({ status: "completed", finishedAt: "2026-06-15" }).where(eq(schema.entries.id, entry1.id));
    await db.update(schema.items).set({ year: 2026 }).where(eq(schema.items.id, item1.id));
    invalidateArchiveCaches(db);

    const counts2 = await statusCounts();
    expect(counts2.games.in_progress ?? 0).toBe(0);
    expect(counts2.games.completed).toBe(1);
    const facets2 = await libraryFacets("games");
    expect(facets2.years).toContain(2026);

    // 3. Task counts bucket generation invalidation
    const [task] = await db
      .insert(schema.tasks)
      .values({ title: "Cache Task", status: "todo", priority: "p2" })
      .returning();
    const prevTaskGen = bucket.workbenchCountsGen;
    bucket.openTasksCount = 1;
    await updateTaskAndHandleRecurrence(task.id, { status: "done" }, db);
    expect(bucket.workbenchCountsGen).toBeGreaterThan(prevTaskGen);
    expect(bucket.openTasksCount).toBeUndefined();

    // 4. Memo counts generation invalidation
    bucket.unarchivedMemosCount = 99;
    invalidateMemoCountsCache(db);
    expect(bucket.unarchivedMemosCount).toBeUndefined();

    resetPerfCachesForDb(db);
  });

  it("matches consolidated overviewStats, inProgressEntries, getMemoStats, finance & focus summaries", async () => {
    const db = await getDb();
    const [gItem] = await db
      .insert(schema.items)
      .values({ type: "game", title: "Playing Game", year: 2026, genres: ["RPG"] })
      .returning();
    await db.insert(schema.gameDetails).values({ itemId: gItem.id, platforms: ["PC"] });
    const [gEntry] = await db
      .insert(schema.entries)
      .values({ itemId: gItem.id, status: "in_progress", rating: "9.0", totalTimeMin: 120 })
      .returning();
    await db.insert(schema.logs).values({
      entryId: gEntry.id,
      kind: "watch",
      durationMin: 45,
      occurredAt: new Date("2026-06-15T12:00:00Z"),
    });

    await db.insert(schema.memos).values({
      content: "测试 Memo #读书",
      tags: ["读书"],
      archived: false,
    });
    await db.insert(schema.financeTransactions).values({
      txType: "expense",
      amountCents: 3500,
      category: "餐饮",
      occurredOn: "2026-06-10",
    });

    invalidateArchiveCaches(db);

    const [ov, tots, inProg, memoStats, finSum, focusSum, cal, gStats, rStats] = await Promise.all([
      overviewStats(2026),
      activityYearTotals(2026),
      inProgressEntries(3),
      getMemoStats(db),
      getFinanceSummary("2026-06", db),
      getFocusSummary("2026-06-10", db),
      getLifeCalendarMonth("2026-06", db),
      gameStats(2026),
      readingStats(2026),
    ]);

    expect(ov.logCount).toBe(tots.count);
    expect(ov.loggedTimeMin).toBe(tots.minutes);
    expect(ov.totals.games).toBeGreaterThanOrEqual(2);
    expect(inProg.games.some((x) => x.item.id === gItem.id && x.gameDetail?.platforms?.[0] === "PC")).toBe(true);
    expect(memoStats.total).toBeGreaterThanOrEqual(1);
    expect(finSum.monthExpenseCents).toBe(3500);
    expect(focusSum.coinBalance).toBe(0);
    expect(cal.events.length).toBeGreaterThanOrEqual(2);
    expect(gStats.totalTimeMin).toBeGreaterThanOrEqual(120);
    expect(rStats.completed).toBe(0);
  });

  it("ignores stale cache buckets on separate PGlite instances", async () => {
    const c = new PGlite();
    const d = drizzle(c, { schema });
    await migrate(d, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    const isolatedDb = d as unknown as DB;
    const stats = await getMemoStats(isolatedDb);
    expect(stats.total).toBe(0);
    await c.close();
  });

  it("identifies mutating SQL, deduplicates concurrent snapshot loads, and invalidates RYOW on Drizzle writes", async () => {
    expect(isMutatingSql("SELECT * FROM tasks WHERE title = 'update'")).toBe(false);
    expect(isMutatingSql("WITH x AS (SELECT 1) SELECT * FROM x")).toBe(false);
    expect(isMutatingSql("INSERT INTO tasks (title) VALUES ('a')")).toBe(true);
    expect(isMutatingSql("  update memos set archived = true")).toBe(true);
    expect(isMutatingSql("DELETE FROM tasks WHERE id = '1'")).toBe(true);
    expect(isMutatingSql("WITH cte AS (SELECT id FROM tasks) UPDATE tasks SET status = 'done'")).toBe(true);

    const db = await getDb();
    resetPerfCachesForDb(db);
    const bucket = getPerfBucket(db, true);

    let loadCount = 0;
    const loader = async () => {
      loadCount += 1;
      const rows = await db.select().from(schema.tasks);
      return rows.length;
    };

    // Concurrent calls share in-flight promise
    const [r1, r2] = await Promise.all([
      getOrLoadPageSnapshot(db, "tasks-len", 30_000, loader, true),
      getOrLoadPageSnapshot(db, "tasks-len", 30_000, loader, true),
    ]);
    expect(r1).toBe(r2);
    expect(loadCount).toBe(1);

    // Subsequent call within TTL hits cached snapshot without running loader
    const r3 = await getOrLoadPageSnapshot(db, "tasks-len", 30_000, loader, true);
    expect(r3).toBe(r1);
    expect(loadCount).toBe(1);

    // Drizzle write triggers logger -> automatic invalidation of pageSnapshots
    const genBeforeWrite = bucket.dataGen;
    await db.insert(schema.tasks).values({ title: "Trigger Snapshot Invalidation", status: "todo", priority: "p2" });
    expect(bucket.dataGen).toBeGreaterThan(genBeforeWrite);

    // Immediate post-write read sees the new row (strict RYOW)
    const r4 = await getOrLoadPageSnapshot(db, "tasks-len", 30_000, loader, true);
    expect(r4).toBe(r1 + 1);
    expect(loadCount).toBe(2);

    // After suppression window passes, subsequent read caches and hits again
    bucket.suppressCacheUntil = 0;
    const r5 = await getOrLoadPageSnapshot(db, "tasks-len", 30_000, loader, true);
    const r6 = await getOrLoadPageSnapshot(db, "tasks-len", 30_000, loader, true);
    expect(r5).toBe(r1 + 1);
    expect(r6).toBe(r1 + 1);
    expect(loadCount).toBe(3);

    // Lightweight active options only return non-archived goals & projects
    const [activeGoal] = await db
      .insert(schema.goals)
      .values({ title: "Active Goal", status: "active" })
      .returning();
    await db.insert(schema.goals).values({ title: "Archived Goal", status: "archived" });
    const [activeProj] = await db
      .insert(schema.projects)
      .values({ title: "Active Project", status: "active", goalId: activeGoal.id })
      .returning();
    await db.insert(schema.projects).values({ title: "Archived Project", status: "archived" });

    const [goalOpts, projOpts] = await Promise.all([
      listActiveGoalOptions(db),
      listActiveProjectOptions(db),
    ]);
    expect(goalOpts.some((g) => g.id === activeGoal.id && g.title === "Active Goal")).toBe(true);
    expect(goalOpts.some((g) => g.title === "Archived Goal")).toBe(false);
    expect(projOpts.some((p) => p.id === activeProj.id && p.goalId === activeGoal.id)).toBe(true);
    expect(projOpts.some((p) => p.title === "Archived Project")).toBe(false);

    // Legacy HMR-preserved bucket shape missing pageSnapshots/inFlightSnapshots should self-heal
    const legacyBucket = getPerfBucket(db, true) as unknown as Record<string, unknown>;
    delete legacyBucket.pageSnapshots;
    delete legacyBucket.inFlightSnapshots;
    delete legacyBucket.dataGen;
    delete legacyBucket.suppressCacheUntil;
    const healed = await getOrLoadPageSnapshot(db, "hmr-heal", 30_000, async () => 42, true);
    expect(healed).toBe(42);
    expect(getPerfBucket(db, true).pageSnapshots.get("hmr-heal")?.value).toBe(42);

    resetPerfCachesForDb(db);
  });
});
