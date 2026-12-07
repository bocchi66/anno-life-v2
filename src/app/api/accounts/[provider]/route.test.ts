import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockDeleteWhere, mockSetSettings } = vi.hoisted(() => ({
  mockDb: { delete: vi.fn() },
  mockDeleteWhere: vi.fn(),
  mockSetSettings: vi.fn(),
}));

vi.mock("@/db", () => ({
  getDb: vi.fn(async () => mockDb),
  schema: {
    linkedAccounts: { provider: "linked_accounts.provider" },
  },
}));

vi.mock("@/lib/settings", () => ({
  setSettings: mockSetSettings,
}));

import { DELETE } from "./route";

describe("DELETE /api/accounts/[provider]", () => {
  beforeEach(() => {
    mockDb.delete.mockReset();
    mockDeleteWhere.mockReset();
    mockSetSettings.mockReset();
    mockDb.delete.mockReturnValue({
      where: mockDeleteWhere.mockResolvedValue(undefined),
    });
  });

  it("rejects unsupported providers with 400", async () => {
    const res = await DELETE(new Request("http://localhost/api/accounts/igdb", { method: "DELETE" }), {
      params: Promise.resolve({ provider: "igdb" }),
    });
    expect(res.status).toBe(400);
    expect(mockDb.delete).not.toHaveBeenCalled();
  });

  it("unlinks steam account and clears steam.id / steam.vanity settings", async () => {
    const res = await DELETE(new Request("http://localhost/api/accounts/steam", { method: "DELETE" }), {
      params: Promise.resolve({ provider: "steam" }),
    });
    expect(res.status).toBe(200);
    expect(mockDb.delete).toHaveBeenCalledTimes(1);
    expect(mockDeleteWhere).toHaveBeenCalledTimes(1);
    expect(mockSetSettings).toHaveBeenCalledWith({ "steam.id": "", "steam.vanity": "" });
  });

  it("unlinks bangumi account without clearing steam settings", async () => {
    const res = await DELETE(new Request("http://localhost/api/accounts/bangumi", { method: "DELETE" }), {
      params: Promise.resolve({ provider: "bangumi" }),
    });
    expect(res.status).toBe(200);
    expect(mockDb.delete).toHaveBeenCalledTimes(1);
    expect(mockSetSettings).not.toHaveBeenCalled();
  });
});
