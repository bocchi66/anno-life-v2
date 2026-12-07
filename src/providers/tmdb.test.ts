import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockFetchJson, mockGetCreds } = vi.hoisted(() => ({
  mockFetchJson: vi.fn(),
  mockGetCreds: vi.fn(),
}));

vi.mock("@/lib/settings", () => ({
  getProviderCredentials: mockGetCreds,
}));

vi.mock("./cache", () => ({
  cachedJson: vi.fn(async (_p: string, _k: string, _ttl: number, loader: () => Promise<unknown>) =>
    loader(),
  ),
}));

vi.mock("./rate-limit", () => ({
  acquireToken: vi.fn(async () => undefined),
}));

vi.mock("./http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./http")>();
  return {
    ...actual,
    fetchJson: mockFetchJson,
  };
});

import { ProviderError } from "./http";
import { tmdbProvider } from "./tmdb";

describe("tmdbProvider documentary sourceType handling", () => {
  beforeEach(() => {
    mockFetchJson.mockReset();
    mockGetCreds.mockResolvedValue({ tmdbToken: "test-token" });
  });

  it("preserves sourceType and url for tv and movie documentaries in searchAll", async () => {
    mockFetchJson.mockResolvedValueOnce({
      results: [
        {
          id: 101,
          media_type: "tv",
          name: "地球脉动",
          first_air_date: "2006-03-05",
          genre_ids: [99],
        },
        {
          id: 202,
          media_type: "movie",
          title: "徒手攀岩",
          release_date: "2018-09-28",
          genre_ids: [99],
        },
      ],
    });

    const results = await tmdbProvider.searchAll!("地球", ["movie", "tv", "documentary"]);
    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({
      type: "documentary",
      sourceType: "tv",
      externalId: "101",
      url: "https://www.themoviedb.org/tv/101",
    });
    expect(results[1]).toMatchObject({
      type: "documentary",
      sourceType: "movie",
      externalId: "202",
      url: "https://www.themoviedb.org/movie/202",
    });
  });

  it("requests /tv/{id} directly when sourceType is tv", async () => {
    mockFetchJson.mockResolvedValueOnce({
      id: 101,
      name: "地球脉动",
      first_air_date: "2006-03-05",
      genres: [{ id: 99, name: "纪录" }],
      number_of_episodes: 11,
    });

    const item = await tmdbProvider.getDetail("101", "documentary", "tv");
    expect(mockFetchJson).toHaveBeenCalledTimes(1);
    expect(mockFetchJson.mock.calls[0][0]).toContain("/tv/101");
    expect(item.type).toBe("documentary");
    expect(item.metadata).toMatchObject({
      tmdbMediaType: "tv",
      tmdbUrl: "https://www.themoviedb.org/tv/101",
    });
  });

  it("falls back to /tv/{id} when documentary /movie/{id} returns 404 without sourceType", async () => {
    mockFetchJson
      .mockRejectedValueOnce(new ProviderError("tmdb", 404, "not found"))
      .mockResolvedValueOnce({
        id: 303,
        name: "蓝色星球",
        first_air_date: "2001-09-12",
        genres: [{ id: 99, name: "纪录" }],
      });

    const item = await tmdbProvider.getDetail("303", "documentary");
    expect(mockFetchJson).toHaveBeenCalledTimes(2);
    expect(mockFetchJson.mock.calls[0][0]).toContain("/movie/303");
    expect(mockFetchJson.mock.calls[1][0]).toContain("/tv/303");
    expect(item.type).toBe("documentary");
    expect(item.metadata).toMatchObject({ tmdbMediaType: "tv" });
  });

  it("switches to /tv/{id} when documentary /movie/{id} lacks genre 99 but /tv/{id} has it", async () => {
    mockFetchJson
      .mockResolvedValueOnce({
        id: 404,
        title: "同名电影",
        genres: [{ id: 18, name: "剧情" }],
      })
      .mockResolvedValueOnce({
        id: 404,
        name: "同名纪录剧集",
        genres: [{ id: 99, name: "纪录" }],
      });

    const item = await tmdbProvider.getDetail("404", "documentary");
    expect(mockFetchJson).toHaveBeenCalledTimes(2);
    expect(item.title).toBe("同名纪录剧集");
    expect(item.metadata).toMatchObject({ tmdbMediaType: "tv" });
  });
});
