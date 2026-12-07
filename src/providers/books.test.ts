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

import { bangumiProvider } from "./bangumi";
import { googleBooksProvider } from "./googlebooks";
import { openLibraryProvider } from "./openlibrary";

describe("book and comic providers", () => {
  beforeEach(() => {
    mockFetchJson.mockReset();
    mockGetCreds.mockResolvedValue({ googleBooksKey: "", bangumiUserAgent: "anon-life/test" });
  });

  it("googleBooksProvider classifies novel, essay, knowledge, and comic and filters by requested types", async () => {
    const payload = {
      items: [
        {
          id: "gb-comic",
          volumeInfo: { title: "钢之炼金术师", categories: ["Comics & Graphic Novels"] },
        },
        {
          id: "gb-essay",
          volumeInfo: { title: "文化苦旅", categories: ["散文"] },
        },
        {
          id: "gb-knowledge",
          volumeInfo: { title: "人类简史", categories: ["History"] },
        },
        {
          id: "gb-book",
          volumeInfo: { title: "三体", categories: ["Science Fiction"] },
        },
      ],
    };
    mockFetchJson.mockResolvedValue(payload);

    const all = await googleBooksProvider.searchAll!("test", ["book", "essay", "knowledge", "comic"]);
    expect(all.map((r) => [r.externalId, r.type])).toEqual([
      ["gb-comic", "comic"],
      ["gb-essay", "essay"],
      ["gb-knowledge", "knowledge"],
      ["gb-book", "book"],
    ]);

    const comicsOnly = await googleBooksProvider.search("test", "comic");
    expect(comicsOnly.map((r) => r.externalId)).toEqual(["gb-comic"]);

    const knowledgeOnly = await googleBooksProvider.search("test", "knowledge");
    expect(knowledgeOnly.map((r) => r.externalId)).toEqual(["gb-knowledge"]);

    const booksOnly = await googleBooksProvider.search("test", "book");
    expect(booksOnly.map((r) => r.externalId)).toEqual(["gb-book"]);
  });

  it("googleBooksProvider.getDetail promotes book to comic when categories match", async () => {
    mockFetchJson.mockResolvedValueOnce({
      id: "gb-1",
      volumeInfo: { title: "电锯人", categories: ["Manga"] },
    });

    const detail = await googleBooksProvider.getDetail("gb-1", "book");
    expect(detail.type).toBe("comic");
  });

  it("openLibraryProvider classifies comics vs books and filters by requested types", async () => {
    mockFetchJson.mockResolvedValue({
      docs: [
        { key: "/works/OL1W", title: "Watchmen", subject: ["Graphic novels"] },
        { key: "/works/OL2W", title: "Dune", subject: ["Science fiction"] },
      ],
    });

    const all = await openLibraryProvider.searchAll!("dune", ["book", "comic"]);
    expect(all.map((r) => [r.externalId, r.type])).toEqual([
      ["OL1W", "comic"],
      ["OL2W", "book"],
    ]);

    const comicsOnly = await openLibraryProvider.search("dune", "comic");
    expect(comicsOnly.map((r) => r.externalId)).toEqual(["OL1W"]);
  });

  it("openLibraryProvider.getDetail promotes work to comic when subjects match", async () => {
    mockFetchJson.mockResolvedValueOnce({
      key: "/works/OL9W",
      title: "灌篮高手",
      subjects: ["漫画", "Sports"],
    });

    const detail = await openLibraryProvider.getDetail("OL9W", "book");
    expect(detail.type).toBe("comic");
  });

  it("handles invalid publish dates gracefully without throwing", async () => {
    mockFetchJson.mockResolvedValueOnce({
      id: "gb-bad-date",
      volumeInfo: { title: "未知日期的书", publishedDate: "unknown-date" },
    });
    const gbDetail = await googleBooksProvider.getDetail("gb-bad-date", "book");
    expect(gbDetail.releaseDate).toBeUndefined();
    expect(gbDetail.year).toBeUndefined();

    mockFetchJson.mockResolvedValueOnce({
      key: "/works/OLBAD",
      title: "年代不详",
      first_publish_date: "unknown",
    });
    const olDetail = await openLibraryProvider.getDetail("OLBAD", "book");
    expect(olDetail.releaseDate).toBeUndefined();
    expect(olDetail.year).toBeUndefined();
  });

  it("openLibraryProvider skips queries shorter than 3 characters without calling upstream", async () => {
    const r1 = await openLibraryProvider.search("阿衰", "comic");
    const r2 = await openLibraryProvider.searchAll!("阿衰", ["book", "comic"]);
    expect(r1).toEqual([]);
    expect(r2).toEqual([]);
    expect(mockFetchJson).not.toHaveBeenCalled();
  });

  it("bangumiProvider supports book/comic search and fills book details on getDetail", async () => {
    mockFetchJson.mockResolvedValueOnce({
      data: [
        {
          id: 9001,
          type: 1,
          name: "阿衰 on line",
          platform: "漫画",
          tags: [{ name: "搞笑", count: 10 }],
        },
      ],
    });

    const results = await bangumiProvider.searchAll!("阿衰", ["book", "essay", "knowledge", "comic"]);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      provider: "bangumi",
      externalId: "9001",
      type: "comic",
      title: "阿衰 on line",
    });

    mockFetchJson
      .mockResolvedValueOnce({
        id: 9001,
        type: 1,
        name: "阿衰 on line",
        platform: "漫画",
        infobox: [{ key: "出版社", value: "云南人民出版社" }],
        tags: [{ name: "漫画", count: 20 }],
      })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ data: [] });

    const detail = await bangumiProvider.getDetail("9001", "comic");
    expect(detail.type).toBe("comic");
    expect(detail.details?.book?.publisher).toBe("云南人民出版社");
    expect(detail.details?.video).toBeUndefined();
  });
});
