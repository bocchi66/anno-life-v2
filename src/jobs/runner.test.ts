import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockFetchJson, mockGetCreds, insertedItems, insertedVideos, insertedEntries, syncRunUpdates } =
  vi.hoisted(() => {
    const dbObj = {
      select: vi.fn(),
      insert: vi.fn(),
      update: vi.fn(),
      transaction: vi.fn(),
    };
    dbObj.transaction.mockImplementation(async (cb: (tx: typeof dbObj) => Promise<unknown>) =>
      cb(dbObj),
    );
    return {
      mockDb: dbObj,
      mockFetchJson: vi.fn(),
      mockGetCreds: vi.fn(),
      insertedItems: [] as Array<Record<string, unknown>>,
      insertedVideos: [] as Array<Record<string, unknown>>,
      insertedEntries: [] as Array<Record<string, unknown>>,
      syncRunUpdates: [] as Array<Record<string, unknown>>,
    };
  });

vi.mock("@/db", () => ({
  getDb: vi.fn(async () => mockDb),
  schema: {
    items: { id: "items.id" },
    videoDetails: { itemId: "video_details.item_id" },
    externalIds: { itemId: "external_ids.item_id", provider: "external_ids.provider", externalId: "external_ids.external_id" },
    entries: { id: "entries.id", itemId: "entries.item_id" },
    linkedAccounts: { provider: "linked_accounts.provider" },
    syncRuns: { id: "sync_runs.id" },
  },
}));

vi.mock("@/lib/settings", () => ({
  getProviderCredentials: mockGetCreds,
  setSettings: vi.fn(async () => undefined),
}));

vi.mock("@/providers/http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/providers/http")>();
  return {
    ...actual,
    fetchJson: mockFetchJson,
  };
});

import { schema } from "@/db";
import { runBangumiImport } from "./runner";

function makeSelectChain(rows: unknown[]) {
  const chain = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(async () => rows),
  };
  return chain;
}

describe("runBangumiImport date sanitization", () => {
  beforeEach(() => {
    insertedItems.length = 0;
    insertedVideos.length = 0;
    insertedEntries.length = 0;
    syncRunUpdates.length = 0;
    mockFetchJson.mockReset();
    mockGetCreds.mockResolvedValue({ bangumiUserAgent: "anon-life/test" });

    mockDb.select.mockImplementation(() => makeSelectChain([]));
    mockDb.update.mockImplementation((table: unknown) => ({
      set: vi.fn((patch: Record<string, unknown>) => {
        if (table === schema.syncRuns) syncRunUpdates.push(patch);
        return { where: vi.fn(async () => undefined) };
      }),
    }));
    mockDb.insert.mockImplementation((table: unknown) => ({
      values: vi.fn((vals: Record<string, unknown>) => {
        if (table === schema.items) {
          insertedItems.push(vals);
          return { returning: vi.fn(async () => [{ id: `item-${insertedItems.length}` }]) };
        }
        if (table === schema.videoDetails) {
          insertedVideos.push(vals);
        } else if (table === schema.entries) {
          insertedEntries.push(vals);
        }
        return {
          onConflictDoNothing: vi.fn(async () => undefined),
          onConflictDoUpdate: vi.fn(async () => undefined),
        };
      }),
    }));
  });

  it("handles invalid and partial Bangumi dates without NaN or failed imports", async () => {
    mockFetchJson.mockResolvedValueOnce({
      total: 2,
      data: [
        {
          subject_id: 1001,
          subject_type: 2,
          rate: 8,
          type: 2,
          ep_status: 12,
          updated_at: "not-a-date",
          subject: {
            id: 1001,
            name: "Unknown Date Anime",
            date: "未定",
            eps: 12,
          },
        },
        {
          subject_id: 1002,
          subject_type: 2,
          rate: 9,
          type: 2,
          ep_status: 24,
          updated_at: "2026-03-15T12:00:00Z",
          subject: {
            id: 1002,
            name: "Partial Date Anime",
            date: "2024-01",
            eps: 24,
          },
        },
      ],
    });

    await runBangumiImport("run-1", "tester");

    expect(insertedItems).toHaveLength(2);
    expect(insertedItems[0].releaseDate).toBeNull();
    expect(insertedItems[0].year).toBeNull();
    expect(insertedVideos[0].seasonYear).toBeNull();
    expect(insertedVideos[0].season).toBeNull();
    expect(insertedEntries[0].finishedAt).toBeNull();

    expect(insertedItems[1].releaseDate).toBe("2024-01-01");
    expect(insertedItems[1].year).toBe(2024);
    expect(insertedVideos[1].seasonYear).toBe(2024);
    expect(insertedVideos[1].season).toBe("2024-01");
    expect(insertedEntries[1].finishedAt).toBe("2026-03-15");

    const finalUpdate = syncRunUpdates.at(-1);
    expect(finalUpdate?.status).toBe("success");
    expect(finalUpdate?.stats).toEqual({ total: 2, created: 2, updated: 0, failed: 0 });
  });
});
