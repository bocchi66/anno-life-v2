import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockInArray } = vi.hoisted(() => ({
  mockDb: { select: vi.fn() },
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
    items: { id: "items.id", type: "items.type" },
    externalIds: { itemId: "external_ids.item_id" },
    gameDetails: { itemId: "game_details.item_id" },
    videoDetails: { itemId: "video_details.item_id" },
    bookDetails: { itemId: "book_details.item_id" },
    persons: { id: "persons.id" },
    itemPersons: { itemId: "item_persons.item_id" },
    entries: { id: "entries.id", itemId: "entries.item_id" },
    logs: { entryId: "logs.entry_id" },
    reviews: { entryId: "reviews.entry_id" },
    collections: { id: "collections.id" },
    collectionEntries: { entryId: "collection_entries.entry_id" },
    linkedAccounts: {},
  },
}));

import { SECTIONS } from "@/lib/media";
import { GET } from "./route";

function makeSelectChain(rows: unknown[]) {
  const chain = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    leftJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    then: (resolve: (value: unknown[]) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(rows).then(resolve, reject),
  };
  return chain;
}

describe("GET /api/export section filtering", () => {
  beforeEach(() => {
    mockDb.select.mockReset();
    mockInArray.mockClear();
  });

  it("rejects invalid section with 400", async () => {
    const res = await GET(new Request("http://localhost/api/export?format=json&section=music"));
    expect(res.status).toBe(400);
    expect(mockDb.select).not.toHaveBeenCalled();
  });

  it("exports filtered CSV for books section including comics", async () => {
    mockDb.select.mockReturnValueOnce(
      makeSelectChain([
        {
          item: { type: "comic", title: "电锯人", originalTitle: null, year: 2019 },
          entry: {
            status: "completed",
            rating: "9.0",
            progress: 11,
            progressTotal: 11,
            totalTimeMin: null,
            startedAt: "2026-01-01",
            finishedAt: "2026-01-10",
            platform: null,
            privateNote: null,
          },
          game: null,
          video: null,
          book: { format: "单行本" },
        },
      ]),
    );

    const res = await GET(new Request("http://localhost/api/export?format=csv&section=books"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain("anon-life-books-");
    expect(mockInArray).toHaveBeenCalledWith("items.type", SECTIONS.books.types);
    const text = await res.text();
    expect(text).toContain("电锯人");
  });

  it("exports filtered JSON for games section with scoped filename", async () => {
    const responses = [
      [{ id: "item-g1", type: "game", title: "Hollow Knight" }],
      [], // externalIds
      [{ itemId: "item-g1" }], // gameDetails
      [], // videoDetails
      [], // bookDetails
      [], // itemPersons
      [{ id: "entry-g1", itemId: "item-g1", status: "completed" }], // entries
    ];
    let idx = 0;
    mockDb.select.mockImplementation(() => makeSelectChain(responses[idx++] ?? []));

    const res = await GET(new Request("http://localhost/api/export?format=json&section=games"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain("anon-life-games-");
    expect(mockInArray).toHaveBeenCalledWith("items.type", SECTIONS.games.types);
    const json = await res.json();
    expect(json.section).toBe("games");
    expect(json.tables.items).toHaveLength(1);
    expect(json.tables.entries).toHaveLength(1);
    expect(json.tables.linkedAccounts).toEqual([]);
  });

  it("keeps default full export filename when section is omitted", async () => {
    mockDb.select.mockImplementation(() => makeSelectChain([]));
    const res = await GET(new Request("http://localhost/api/export?format=json"));
    expect(res.status).toBe(200);
    const disposition = res.headers.get("content-disposition") ?? "";
    expect(disposition).toMatch(/filename="anon-life-\d{4}-\d{2}-\d{2}\.json"/);
    const json = await res.json();
    expect(json.section).toBe("all");
  });
});
