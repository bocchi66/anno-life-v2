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
  invalidateArchiveCaches,
  invalidateMemoCountsCache,
  invalidateTaskCountsCache,
  resetPerfCachesForDb,
} from "./perf-cache";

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
});
