import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, whereArgs } = vi.hoisted(() => ({
  mockDb: { select: vi.fn() },
  whereArgs: [] as unknown[],
}));

vi.mock("@/db", () => ({
  getDb: vi.fn(async () => mockDb),
  schema: {
    entries: {
      id: "entries.id",
      itemId: "entries.item_id",
      status: "entries.status",
      rating: "entries.rating",
      favorite: "entries.favorite",
      createdAt: "entries.created_at",
      finishedAt: "entries.finished_at",
      totalTimeMin: "entries.total_time_min",
      updatedAt: "entries.updated_at",
    },
    items: {
      id: "items.id",
      type: "items.type",
      year: "items.year",
      countries: "items.countries",
      title: "items.title",
      originalTitle: "items.original_title",
      aliases: "items.aliases",
      genres: "items.genres",
      releaseDate: "items.release_date",
    },
    gameDetails: { itemId: "game_details.item_id" },
    videoDetails: { itemId: "video_details.item_id" },
    bookDetails: { itemId: "book_details.item_id" },
  },
}));

import { filterSectionGenres, libraryFacets, listLibrary } from "./library";

function makeSelectChain(rows: unknown[]) {
  const chain = {
    from: vi.fn(() => chain),
    selectDistinct: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    where: vi.fn((arg: unknown) => {
      whereArgs.push(arg);
      return chain;
    }),
    groupBy: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    offset: vi.fn(async () => rows),
    then: (resolve: (value: unknown[]) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(rows).then(resolve, reject),
  };
  return chain;
}

function makeFacetsDbMock(responses: unknown[][]) {
  let idx = 0;
  return {
    select: vi.fn(() => makeSelectChain(responses[idx++] ?? [])),
    selectDistinct: vi.fn(() => makeSelectChain(responses[idx++] ?? [])),
  };
}

describe("listLibrary rating=0 filter", () => {
  beforeEach(() => {
    whereArgs.length = 0;
    mockDb.select.mockReset();
  });

  it("applies where condition when rating is 0", async () => {
    let idx = 0;
    mockDb.select.mockImplementation(() => {
      idx += 1;
      if (idx === 1) return makeSelectChain([{ value: 0 }]);
      return makeSelectChain([]);
    });

    await listLibrary({ rating: 0 });
    expect(whereArgs[0]).toBeDefined();
  });

  it("omits where condition when no filters are passed", async () => {
    let idx = 0;
    mockDb.select.mockImplementation(() => {
      idx += 1;
      if (idx === 1) return makeSelectChain([{ value: 0 }]);
      return makeSelectChain([]);
    });

    await listLibrary({});
    expect(whereArgs[0]).toBeUndefined();
  });

  it("applies where condition when genre is specified", async () => {
    let idx = 0;
    mockDb.select.mockImplementation(() => {
      idx += 1;
      if (idx === 1) return makeSelectChain([{ value: 0 }]);
      return makeSelectChain([]);
    });

    await listLibrary({ section: "games", genre: "动作" });
    expect(whereArgs[0]).toBeDefined();
  });
});

describe("libraryFacets genres", () => {
  it("returns aggregated genres for games section and filters empty names", async () => {
    const dbMock = makeFacetsDbMock([
      [{ year: 2024 }],
      [
        { name: "动作", value: 12 },
        { name: "", value: 2 },
        { name: "独立", value: 5 },
      ],
      [{ rating: "9.0", value: 3 }],
    ]);
    mockDb.select = dbMock.select;
    (mockDb as Record<string, unknown>).selectDistinct = dbMock.selectDistinct;

    const facets = await libraryFacets("games");
    expect(facets.genres).toEqual([
      { name: "动作", value: 12 },
      { name: "独立", value: 5 },
    ]);
  });

  it("returns aggregated genres for non-game sections as well", async () => {
    const dbMock = makeFacetsDbMock([
      [{ year: 2024 }],
      [{ name: "日本", value: 4 }],
      [
        { name: "剧情", value: 8 },
        { name: "", value: 1 },
        { name: "科幻", value: 3 },
      ],
      [{ rating: "8.0", value: 2 }],
    ]);
    mockDb.select = dbMock.select;
    (mockDb as Record<string, unknown>).selectDistinct = dbMock.selectDistinct;

    const facets = await libraryFacets("movies");
    expect(facets.genres).toEqual([
      { name: "剧情", value: 8 },
      { name: "科幻", value: 3 },
    ]);
  });
});

describe("filterSectionGenres", () => {
  it("filters out miscellaneous tags for anime while keeping mainstream genres", () => {
    const filtered = filterSectionGenres("anime", [
      { name: "TV", value: 50 },
      { name: "科幻", value: 30 },
      { name: "2024年4月", value: 25 },
      { name: "漫画改", value: 22 },
      { name: "日常", value: 18 },
      { name: "MAPPA", value: 15 },
      { name: "日本", value: 14 },
      { name: "悬疑", value: 12 },
      { name: "轻小说改", value: 10 },
      { name: "原创", value: 9 },
      { name: "异世界", value: 8 },
      { name: "Sci-Fi & Fantasy", value: 6 },
    ]);

    expect(filtered.map((g) => g.name)).toEqual(["科幻", "日常", "悬疑", "异世界", "Sci-Fi & Fantasy"]);
  });

  it("filters out miscellaneous tags for movies while keeping mainstream genres", () => {
    const filtered = filterSectionGenres("movies", [
      { name: "剧情", value: 20 },
      { name: "院线", value: 15 },
      { name: "科幻", value: 12 },
      { name: "纪录", value: 9 },
      { name: "Action & Adventure", value: 5 },
      { name: "豆瓣高分", value: 4 },
    ]);

    expect(filtered.map((g) => g.name)).toEqual(["剧情", "科幻", "纪录", "Action & Adventure"]);
  });

  it("filters out miscellaneous tags for books while keeping mainstream genres", () => {
    const filtered = filterSectionGenres("books", [
      { name: "科幻", value: 18 },
      { name: "New York Times bestseller", value: 15 },
      { name: "历史", value: 12 },
      { name: "Large type books", value: 10 },
      { name: "Fiction", value: 9 },
      { name: "Translations into Chinese", value: 7 },
      { name: "Comics & Graphic Novels", value: 6 },
      { name: "Manga", value: 5 },
      { name: "绝版", value: 3 },
    ]);

    expect(filtered.map((g) => g.name)).toEqual([
      "科幻",
      "历史",
      "Fiction",
      "Comics & Graphic Novels",
      "Manga",
    ]);
  });

  it("keeps all non-empty genres for games", () => {
    const raw = [
      { name: "独立", value: 10 },
      { name: "类银河战士恶魔城", value: 5 },
      { name: "", value: 1 },
    ];
    expect(filterSectionGenres("games", raw).map((g) => g.name)).toEqual(["独立", "类银河战士恶魔城"]);
  });
});
