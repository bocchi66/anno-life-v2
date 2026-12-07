import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockGetSettings, mockCreateSyncRun, mockLaunch } = vi.hoisted(() => ({
  mockDb: { select: vi.fn() },
  mockGetSettings: vi.fn(),
  mockCreateSyncRun: vi.fn(),
  mockLaunch: vi.fn(),
}));

vi.mock("@/db", () => ({
  getDb: vi.fn(async () => mockDb),
  schema: {
    syncRuns: {
      id: "sync_runs.id",
      kind: "sync_runs.kind",
      status: "sync_runs.status",
      createdAt: "sync_runs.created_at",
      finishedAt: "sync_runs.finished_at",
    },
    linkedAccounts: { provider: "linked_accounts.provider" },
  },
}));

vi.mock("@/lib/settings", () => ({
  getSettings: mockGetSettings,
}));

vi.mock("./runner", () => ({
  createSyncRun: mockCreateSyncRun,
  launch: mockLaunch,
  runMetadataRefresh: vi.fn(),
  runSteamSync: vi.fn(),
}));

import { schedulerTick } from "./scheduler";

function makeSelectChain(rows: unknown[]) {
  const chain = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    limit: vi.fn(async () => rows),
  };
  return chain;
}

describe("schedulerTick re-entrancy and failure backoff", () => {
  beforeEach(() => {
    mockDb.select.mockReset();
    mockGetSettings.mockReset();
    mockCreateSyncRun.mockReset();
    mockLaunch.mockReset();
    mockCreateSyncRun.mockResolvedValue({ id: "run-new" });
  });

  it("skips launching when an active run already exists", async () => {
    mockGetSettings.mockResolvedValueOnce({
      "sync.steamDaily": false,
      "sync.metadataWeekly": true,
    });
    // hasActiveRun returns an existing active run
    mockDb.select.mockReturnValueOnce(makeSelectChain([{ id: "active-1" }]));

    await schedulerTick();
    expect(mockCreateSyncRun).not.toHaveBeenCalled();
    expect(mockLaunch).not.toHaveBeenCalled();
  });

  it("skips launching when a recent failure is within the 6h backoff window", async () => {
    mockGetSettings.mockResolvedValueOnce({
      "sync.steamDaily": false,
      "sync.metadataWeekly": true,
    });
    const recentFailure = new Date(Date.now() - 2 * 60 * 60 * 1000);
    // 1. hasActiveRun -> []
    // 2. inFailureBackoff -> recent failed run
    const responses = [[], [{ finishedAt: recentFailure, createdAt: recentFailure }]];
    let idx = 0;
    mockDb.select.mockImplementation(() => makeSelectChain(responses[idx++] ?? []));

    await schedulerTick();
    expect(mockCreateSyncRun).not.toHaveBeenCalled();
    expect(mockLaunch).not.toHaveBeenCalled();
  });

  it("creates and launches a run when no active run, no backoff, and due", async () => {
    mockGetSettings.mockResolvedValueOnce({
      "sync.steamDaily": false,
      "sync.metadataWeekly": true,
    });
    // 1. hasActiveRun -> []
    // 2. inFailureBackoff -> []
    // 3. lastFinishedRun -> [] (never run -> due)
    const responses = [[], [], []];
    let idx = 0;
    mockDb.select.mockImplementation(() => makeSelectChain(responses[idx++] ?? []));

    await schedulerTick();
    expect(mockCreateSyncRun).toHaveBeenCalledWith("metadata.refresh");
    expect(mockLaunch).toHaveBeenCalledTimes(1);
  });
});
