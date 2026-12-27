import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockSelect, mockFrom } = vi.hoisted(() => {
  const mockLimit = vi.fn();
  const mockOrderBy = vi.fn(() => ({ limit: mockLimit }));
  const mockWhere = vi.fn(() => ({ orderBy: mockOrderBy }));
  const mockFrom = vi.fn(() => ({ where: mockWhere }));
  const mockSelect = vi.fn(() => ({ from: mockFrom }));
  return {
    mockDb: { select: mockSelect, _limit: mockLimit, _where: mockWhere, _orderBy: mockOrderBy },
    mockSelect,
    mockFrom,
  };
});

vi.mock("@/db", () => ({
  getDb: vi.fn(async () => mockDb),
  schema: {
    items: {
      id: "items.id",
      title: "items.title",
      originalTitle: "items.original_title",
      type: "items.type",
      year: "items.year",
      updatedAt: "items.updated_at",
    },
    tasks: {
      id: "tasks.id",
      title: "tasks.title",
      description: "tasks.description",
      status: "tasks.status",
      priority: "tasks.priority",
      dueDate: "tasks.due_date",
      updatedAt: "tasks.updated_at",
    },
    memos: {
      id: "memos.id",
      content: "memos.content",
      tags: "memos.tags",
      archived: "memos.archived",
      pinned: "memos.pinned",
      createdAt: "memos.created_at",
    },
    documents: {
      id: "documents.id",
      title: "documents.title",
      category: "documents.category",
      content: "documents.content",
      archived: "documents.archived",
      updatedAt: "documents.updated_at",
    },
    goals: {
      id: "goals.id",
      title: "goals.title",
      description: "goals.description",
      status: "goals.status",
      progress: "goals.progress",
      updatedAt: "goals.updated_at",
    },
    projects: {
      id: "projects.id",
      title: "projects.title",
      description: "projects.description",
      status: "projects.status",
      updatedAt: "projects.updated_at",
    },
    habits: {
      id: "habits.id",
      title: "habits.title",
      frequencyType: "habits.frequency_type",
      archived: "habits.archived",
      updatedAt: "habits.updated_at",
    },
    periodicReviews: {
      id: "periodic_reviews.id",
      title: "periodic_reviews.title",
      periodType: "periodic_reviews.period_type",
      periodKey: "periodic_reviews.period_key",
      summaryMd: "periodic_reviews.summary_md",
      startDate: "periodic_reviews.start_date",
    },
    assets: {
      id: "assets.id",
      name: "assets.name",
      brand: "assets.brand",
      category: "assets.category",
      status: "assets.status",
      updatedAt: "assets.updated_at",
    },
    shopRewards: {
      id: "shop_rewards.id",
      title: "shop_rewards.title",
      description: "shop_rewards.description",
      costCoins: "shop_rewards.cost_coins",
      archived: "shop_rewards.archived",
      updatedAt: "shop_rewards.updated_at",
    },
  },
}));

import { GET } from "./route";

describe("GET /api/workbench/search", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb._limit
      .mockResolvedValueOnce([{ id: "i1", title: "塞尔达传说", originalTitle: null, type: "game", year: 2023 }])
      .mockResolvedValueOnce([{ id: "t1", title: "整理待办", status: "todo", priority: "p1", dueDate: "2026-12-26" }])
      .mockResolvedValueOnce([{ id: "m1", content: "今天想到一个点子", tags: ["想法"], createdAt: "2026-12-26T00:00:00Z" }])
      .mockResolvedValueOnce([{ id: "d1", title: "底层逻辑", category: "底层逻辑", updatedAt: "2026-12-26T00:00:00Z" }])
      .mockResolvedValueOnce([{ id: "g1", title: "完成工作台", status: "active", progress: 60 }])
      .mockResolvedValueOnce([{ id: "p1", title: "M2 项目", status: "active" }])
      .mockResolvedValueOnce([{ id: "h1", title: "每日阅读", frequencyType: "daily" }])
      .mockResolvedValueOnce([{ id: "r1", title: "2026 第 52 周复盘", periodType: "weekly", periodKey: "2026-W52" }])
      .mockResolvedValueOnce([{ id: "a1", name: "MacBook Pro", category: "数码硬件", status: "in_use" }])
      .mockResolvedValueOnce([{ id: "rw1", title: "精品咖啡", costCoins: 30 }]);
  });

  it("returns recent items across all 10 entities when query is empty", async () => {
    const res = await GET(new Request("http://localhost/api/workbench/search"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.error).toBeNull();
    expect(json.data.items).toHaveLength(1);
    expect(json.data.tasks).toHaveLength(1);
    expect(json.data.memos).toHaveLength(1);
    expect(json.data.documents).toHaveLength(1);
    expect(json.data.goals).toHaveLength(1);
    expect(json.data.projects).toHaveLength(1);
    expect(json.data.habits).toHaveLength(1);
    expect(json.data.reviews).toHaveLength(1);
    expect(json.data.assets).toHaveLength(1);
    expect(json.data.rewards).toHaveLength(1);
    expect(mockSelect).toHaveBeenCalledTimes(10);
    expect(mockFrom).toHaveBeenCalledTimes(10);
  });

  it("searches with a non-empty query string across all entities", async () => {
    const res = await GET(new Request("http://localhost/api/workbench/search?q=100%25_test"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.tasks[0]?.id).toBe("t1");
    expect(json.data.reviews[0]?.id).toBe("r1");
    expect(json.data.assets[0]?.id).toBe("a1");
    expect(json.data.rewards[0]?.id).toBe("rw1");
    expect(mockDb._where).toHaveBeenCalledTimes(10);
  });
});
