import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockSet, mockInsertValues } = vi.hoisted(() => ({
  mockDb: {
    select: vi.fn(),
    update: vi.fn(),
    insert: vi.fn(),
  },
  mockSet: vi.fn(),
  mockInsertValues: vi.fn(),
}));

vi.mock("@/db", () => ({
  getDb: vi.fn(async () => mockDb),
  schema: {
    entries: { id: "entries.id", itemId: "entries.item_id" },
    items: { id: "items.id" },
    logs: { entryId: "logs.entry_id" },
    reviews: { entryId: "reviews.entry_id" },
  },
}));

import { GET, PATCH } from "./route";

function makeSelectChain(rows: unknown[]) {
  const chain = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(async () => rows),
  };
  return chain;
}

const ENTRY_ID = "00000000-0000-4000-8000-000000000001";

describe("PATCH /api/entries/[id] date handling", () => {
  const existingRow = {
    entry: {
      id: ENTRY_ID,
      itemId: "00000000-0000-4000-8000-000000000002",
      status: "in_progress",
      startedAt: "2026-01-01",
      finishedAt: null,
    },
    item: {
      id: "00000000-0000-4000-8000-000000000002",
      type: "movie",
      title: "Test Movie",
    },
  };

  beforeEach(() => {
    mockDb.select.mockReset();
    mockDb.update.mockReset();
    mockDb.insert.mockReset();
    mockSet.mockReset();
    mockInsertValues.mockReset();

    mockDb.select.mockImplementation(() => makeSelectChain([existingRow]));
    mockDb.update.mockImplementation(() => ({
      set: mockSet.mockImplementation(() => ({
        where: vi.fn(async () => undefined),
      })),
    }));
    mockDb.insert.mockImplementation(() => ({
      values: mockInsertValues.mockResolvedValue(undefined),
    }));
  });

  it("keeps finishedAt as null when explicitly passed with status completed", async () => {
    const req = new Request(`http://localhost/api/entries/${ENTRY_ID}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "completed", finishedAt: null }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: ENTRY_ID }) });
    expect(res.status).toBe(200);
    expect(mockSet).toHaveBeenCalledTimes(1);
    const updates = mockSet.mock.calls[0][0];
    expect(updates.status).toBe("completed");
    expect(updates.finishedAt).toBeNull();
  });

  it("auto-fills finishedAt with today when completing without finishedAt", async () => {
    const req = new Request(`http://localhost/api/entries/${ENTRY_ID}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "completed" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: ENTRY_ID }) });
    expect(res.status).toBe(200);
    expect(mockSet).toHaveBeenCalledTimes(1);
    const updates = mockSet.mock.calls[0][0];
    expect(updates.status).toBe("completed");
    expect(updates.finishedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("returns 404 without querying db when id is not a valid UUID", async () => {
    const res = await GET(new Request("http://localhost/api/entries/not-a-uuid"), {
      params: Promise.resolve({ id: "not-a-uuid" }),
    });
    expect(res.status).toBe(404);
    expect(mockDb.select).not.toHaveBeenCalled();
  });

  it("returns 422 when finishedAt has invalid date format", async () => {
    const req = new Request(`http://localhost/api/entries/${ENTRY_ID}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ finishedAt: "2026/01/01" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: ENTRY_ID }) });
    expect(res.status).toBe(422);
    expect(mockDb.update).not.toHaveBeenCalled();
  });
});
