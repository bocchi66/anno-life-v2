import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockGetProvider } = vi.hoisted(() => ({
  mockDb: {
    select: vi.fn(),
    update: vi.fn(),
  },
  mockGetProvider: vi.fn(),
}));

vi.mock("@/db", () => ({
  getDb: vi.fn(async () => mockDb),
  schema: {
    items: { id: "items.id" },
    gameDetails: { itemId: "game_details.item_id" },
    videoDetails: { itemId: "video_details.item_id" },
    bookDetails: { itemId: "book_details.item_id" },
    externalIds: { itemId: "external_ids.item_id" },
    persons: { id: "persons.id" },
    itemPersons: { itemId: "item_persons.item_id", ordering: "item_persons.ordering" },
  },
}));

vi.mock("@/providers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/providers")>();
  return {
    ...actual,
    getProvider: mockGetProvider,
  };
});

import { PROVIDER_ORDER } from "@/providers";
import {
  orderRefreshCandidates,
  refreshItemMetadata,
  resolveDocumentarySourceType,
} from "./items";

function makeSelectChain(rows: unknown[]) {
  const chain = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    orderBy: vi.fn(async () => rows),
    limit: vi.fn(async () => rows),
    then: (resolve: (value: unknown[]) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(rows).then(resolve, reject),
  };
  return chain;
}

function mockBundleSelects(
  item: Record<string, unknown>,
  externalIds: Array<{ provider: string; externalId: string }>,
) {
  let call = 0;
  mockDb.select.mockImplementation(() => {
    const idx = call % 6;
    call += 1;
    if (idx === 0) return makeSelectChain([item]);
    if (idx === 4) return makeSelectChain(externalIds);
    return makeSelectChain([]);
  });
}

describe("items provider priority and refresh behavior", () => {
  beforeEach(() => {
    mockDb.select.mockReset();
    mockDb.update.mockReset();
    mockGetProvider.mockReset();
    const updateChain = {
      set: vi.fn(() => updateChain),
      where: vi.fn(async () => undefined),
    };
    mockDb.update.mockReturnValue(updateChain);
  });

  it("keeps AniList out of anime PROVIDER_ORDER and preserves expected priorities", () => {
    expect(PROVIDER_ORDER.anime_series).toEqual(["tmdb", "bangumi"]);
    expect(PROVIDER_ORDER.anime_movie).toEqual(["tmdb", "bangumi"]);
    expect(PROVIDER_ORDER.anime_series).not.toContain("anilist");
    expect(PROVIDER_ORDER.documentary).toEqual(["tmdb"]);
    expect(PROVIDER_ORDER.book).toEqual(["bangumi", "googlebooks", "openlibrary"]);
    expect(PROVIDER_ORDER.light_novel).toEqual(["bangumi", "googlebooks", "openlibrary"]);
    expect(PROVIDER_ORDER.essay).toEqual(["bangumi", "googlebooks", "openlibrary"]);
    expect(PROVIDER_ORDER.knowledge).toEqual(["bangumi", "googlebooks", "openlibrary"]);
    expect(PROVIDER_ORDER.comic).toEqual(["bangumi", "googlebooks", "openlibrary"]);
  });

  it("orders anime refresh candidates as tmdb -> bangumi -> others", () => {
    const ordered = orderRefreshCandidates("anime_series", [
      { provider: "anilist", externalId: "1" },
      { provider: "bangumi", externalId: "2" },
      { provider: "tmdb", externalId: "3" },
    ]);
    expect(ordered.map((c) => c.provider)).toEqual(["tmdb", "bangumi", "anilist"]);

    const movieOrdered = orderRefreshCandidates("movie", [
      { provider: "imdb", externalId: "tt1" },
      { provider: "tmdb", externalId: "99" },
    ]);
    expect(movieOrdered.map((c) => c.provider)).toEqual(["tmdb"]);
  });

  it("resolves documentary sourceType from metadata", () => {
    expect(resolveDocumentarySourceType("documentary", "tmdb", { tmdbMediaType: "tv" })).toBe("tv");
    expect(
      resolveDocumentarySourceType("documentary", "tmdb", {
        tmdbUrl: "https://www.themoviedb.org/movie/123",
      }),
    ).toBe("movie");
    expect(resolveDocumentarySourceType("movie", "tmdb", { tmdbMediaType: "tv" })).toBeUndefined();
    expect(resolveDocumentarySourceType("documentary", "bangumi", { tmdbMediaType: "tv" })).toBeUndefined();
  });

  it("prefers TMDB for anime refresh and falls back to Bangumi when TMDB fails", async () => {
    const item = {
      id: "item-1",
      type: "anime_series",
      title: "葬送的芙莉莲",
      originalTitle: null,
      aliases: [],
      coverUrl: null,
      backdropUrl: null,
      summary: null,
      releaseDate: null,
      year: 2023,
      genres: [],
      countries: [],
      languages: [],
      externalRating: null,
      metadata: {},
    };
    mockBundleSelects(item, [
      { provider: "bangumi", externalId: "400602" },
      { provider: "tmdb", externalId: "209867" },
    ]);

    const tmdbDetail = vi.fn().mockRejectedValueOnce(new Error("TMDB timeout"));
    const bangumiDetail = vi.fn().mockResolvedValueOnce({
      provider: "bangumi",
      externalId: "400602",
      type: "anime_series",
      title: "葬送的芙莉莲",
      summary: "来自 Bangumi 的简介",
    });

    mockGetProvider.mockImplementation((id: string) => {
      if (id === "tmdb") return { id: "tmdb", getDetail: tmdbDetail };
      if (id === "bangumi") return { id: "bangumi", getDetail: bangumiDetail };
      return undefined;
    });

    await refreshItemMetadata("item-1");

    expect(tmdbDetail).toHaveBeenCalledWith("209867", "anime_series", undefined);
    expect(bangumiDetail).toHaveBeenCalledWith("400602", "anime_series", undefined);
    expect(mockDb.update).toHaveBeenCalledTimes(1);
  });
});
