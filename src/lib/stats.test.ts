import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockGetSetting, mockInArray } = vi.hoisted(() => ({
  mockDb: { select: vi.fn() },
  mockGetSetting: vi.fn(),
  mockInArray: vi.fn((col: unknown, vals: unknown) => ({ op: "inArray", col, vals })),
}));

vi.mock("drizzle-orm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("drizzle-orm")>();
  return {
    ...actual,
    inArray: mockInArray,
  };
});

vi.mock("@/db", () => ({
  getDb: vi.fn(async () => mockDb),
  schema: {
    items: { id: "items.id", type: "items.type", title: "items.title", coverUrl: "items.cover_url", coverLocal: "items.cover_local" },
    entries: { id: "entries.id", itemId: "entries.item_id", rating: "entries.rating", totalTimeMin: "entries.total_time_min", status: "entries.status", platform: "entries.platform", finishedAt: "entries.finished_at" },
    bookDetails: { itemId: "book_details.item_id", pageCount: "book_details.page_count" },
    logs: { entryId: "logs.entry_id", durationMin: "logs.duration_min", occurredAt: "logs.occurred_at" },
  },
}));

vi.mock("@/lib/settings", () => ({
  getSetting: mockGetSetting,
}));

import { SECTIONS } from "./media";
import {
  activityHeatmap,
  countryDistribution,
  decadeDistribution,
  gameStats,
  genreDistribution,
  ratingDistribution,
  readingStats,
} from "./stats";

function makeSelectChain(rows: unknown[]) {
  const chain = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    leftJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    groupBy: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    limit: vi.fn(async () => rows),
    then: (resolve: (value: unknown[]) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(rows).then(resolve, reject),
  };
  return chain;
}

describe("stats calculations", () => {
  beforeEach(() => {
    mockDb.select.mockReset();
    mockGetSetting.mockReset();
    mockInArray.mockClear();
  });

  it("includes 10.0 ratings in the 9–10 bucket", async () => {
    mockDb.select.mockReturnValueOnce(
      makeSelectChain([
        { bucket: 8, value: 3 },
        { bucket: 9, value: 2 },
        { bucket: 10, value: 1 },
      ]),
    );

    const dist = await ratingDistribution();
    expect(dist).toHaveLength(10);
    expect(dist[8]).toEqual({ bucket: 8, label: "8–9", value: 3 });
    expect(dist[9]).toEqual({ bucket: 9, label: "9–10", value: 3 });
  });

  it("computes gameStats totalTimeMin from full aggregation rather than top 10 slice", async () => {
    const responses = [
      [{ id: "g1", title: "Game 1", coverUrl: null, coverLocal: null, minutes: 600, status: "completed" }],
      [{ status: "completed", value: 12, completedYear: 5, timeMin: 4200 }],
      [{ name: "Steam", value: 12 }],
    ];
    let idx = 0;
    mockDb.select.mockImplementation(() => makeSelectChain(responses[idx++] ?? []));

    const stats = await gameStats(2026);
    expect(stats.top).toHaveLength(1);
    expect(stats.totalTimeMin).toBe(4200);
    expect(stats.completedThisYear).toBe(5);
  });

  it("includes both book and comic types in readingStats", async () => {
    mockGetSetting.mockResolvedValueOnce(10);
    const responses = [[{ completed: 6, pages: 1500 }], [{ value: 320 }]];
    let idx = 0;
    mockDb.select.mockImplementation(() => makeSelectChain(responses[idx++] ?? []));

    const stats = await readingStats(2026);
    expect(stats).toEqual({
      goal: 10,
      completed: 6,
      progress: 60,
      pages: 1500,
      minutes: 320,
    });
    expect(mockInArray).toHaveBeenCalledTimes(2);
    for (const call of mockInArray.mock.calls) {
      expect(call[1]).toEqual(SECTIONS.books.types);
    }
  });

  it("maps activityHeatmap rows cleanly using year extraction", async () => {
    mockDb.select.mockReturnValueOnce(
      makeSelectChain([
        { date: "2026-01-01", count: "2", minutes: 45 },
        { date: "2026-12-31", count: 1, minutes: 30 },
      ]),
    );

    const days = await activityHeatmap(2026);
    expect(days).toEqual([
      { date: "2026-01-01", count: 2, minutes: 45 },
      { date: "2026-12-31", count: 1, minutes: 30 },
    ]);
  });

  it("joins entries in genre, decade, and country distributions and formats output", async () => {
    const genreChain = makeSelectChain([
      { name: "科幻", value: 5 },
      { name: "", value: 1 },
    ]);
    const decadeChain = makeSelectChain([{ decade: 2020, value: 8 }]);
    const countryChain = makeSelectChain([
      { name: "日本", value: 10 },
      { name: "", value: 2 },
    ]);

    mockDb.select
      .mockReturnValueOnce(genreChain)
      .mockReturnValueOnce(decadeChain)
      .mockReturnValueOnce(countryChain);

    const genres = await genreDistribution();
    const decades = await decadeDistribution();
    const countries = await countryDistribution();

    expect(genreChain.innerJoin).toHaveBeenCalledTimes(1);
    expect(decadeChain.innerJoin).toHaveBeenCalledTimes(1);
    expect(countryChain.innerJoin).toHaveBeenCalledTimes(1);

    expect(genres).toEqual([{ name: "科幻", value: 5 }]);
    expect(decades).toEqual([{ label: "2020s", value: 8, decade: 2020 }]);
    expect(countries).toEqual([{ name: "日本", value: 10 }]);
  });
});
