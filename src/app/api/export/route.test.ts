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
    tasks: { id: "tasks.id" },
    taskSubtasks: { id: "task_subtasks.id" },
    memos: { id: "memos.id" },
    memoRelations: { id: "memo_relations.id" },
    documents: { id: "documents.id" },
    attachments: { id: "attachments.id" },
    focusAreas: { id: "focus_areas.id" },
    goals: { id: "goals.id" },
    keyResults: { id: "key_results.id" },
    projects: { id: "projects.id" },
    habits: { id: "habits.id" },
    habitLogs: { id: "habit_logs.id" },
    periodicReviews: { id: "periodic_reviews.id" },
    financeTransactions: { id: "finance_transactions.id" },
    financeBudgets: { id: "finance_budgets.id" },
    assets: { id: "assets.id" },
    bodyMetrics: { id: "body_metrics.id" },
    exerciseLibrary: { id: "exercise_library.id" },
    workoutLogs: { id: "workout_logs.id" },
    focusSessions: { id: "focus_sessions.id" },
    shopRewards: { id: "shop_rewards.id" },
    coinLedger: { id: "coin_ledger.id" },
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

  it("keeps default full export filename and includes M1-M3 workbench tables without secrets", async () => {
    const byTable = new Map<unknown, unknown[]>([
      ["tasks", [{ id: "task-1", title: "测试待办" }]],
      ["memos", [{ id: "memo-1", content: "测试闪念" }]],
      ["goals", [{ id: "goal-1", title: "测试目标" }]],
      ["financeTransactions", [{ id: "tx-1", amountCents: 1200 }]],
      ["focusSessions", [{ id: "fs-1", actualMin: 25 }]],
    ]);
    mockDb.select.mockImplementation(() => ({
      from: (table: unknown) => {
        if (table && typeof table === "object" && "id" in table) {
          const tag = String((table as { id: string }).id).split(".")[0];
          const camel = tag.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
          return makeSelectChain(byTable.get(camel) ?? []);
        }
        return makeSelectChain([]);
      },
    }));

    const res = await GET(new Request("http://localhost/api/export?format=json"));
    expect(res.status).toBe(200);
    const disposition = res.headers.get("content-disposition") ?? "";
    expect(disposition).toMatch(/filename="anon-life-\d{4}-\d{2}-\d{2}\.json"/);
    const json = await res.json();
    expect(json.section).toBe("all");
    expect(json.version).toBe(3);
    expect(json.tables.tasks).toEqual([{ id: "task-1", title: "测试待办" }]);
    expect(json.tables.memos).toEqual([{ id: "memo-1", content: "测试闪念" }]);
    expect(json.tables.goals).toEqual([{ id: "goal-1", title: "测试目标" }]);
    expect(json.tables.financeTransactions).toEqual([{ id: "tx-1", amountCents: 1200 }]);
    expect(json.tables.focusSessions).toEqual([{ id: "fs-1", actualMin: 25 }]);
    expect("settings" in json.tables).toBe(false);
    expect("apiTokens" in json.tables).toBe(false);
  });
});
