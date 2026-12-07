import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockProviderFetch } = vi.hoisted(() => ({
  mockProviderFetch: vi.fn(),
}));

vi.mock("@/providers/http", () => ({
  providerFetch: mockProviderFetch,
}));

import { GET } from "./route";

const PNG_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function makeImgResponse(status: number, body?: Uint8Array) {
  if (status >= 400) {
    return new Response("error", { status });
  }
  return new Response(new Uint8Array(body ?? PNG_BYTES), {
    status: 200,
    headers: {
      "content-type": "image/png",
      "content-length": String((body ?? PNG_BYTES).byteLength),
    },
  });
}

describe("GET /api/image circuit breaker", () => {
  let tempDir: string;
  const prevCacheDir = process.env.IMAGE_CACHE_DIR;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T00:00:00Z"));
    mockProviderFetch.mockReset();
    tempDir = mkdtempSync(path.join(os.tmpdir(), "anon-img-test-"));
    process.env.IMAGE_CACHE_DIR = tempDir;
  });

  afterEach(() => {
    vi.useRealTimers();
    if (prevCacheDir === undefined) delete process.env.IMAGE_CACHE_DIR;
    else process.env.IMAGE_CACHE_DIR = prevCacheDir;
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("does not trip circuit breaker on 404 responses", async () => {
    const url1 = "https://image.tmdb.org/t/p/w500/missing1.png";
    const url2 = "https://image.tmdb.org/t/p/w500/missing2.png";
    const url3 = "https://image.tmdb.org/t/p/w500/missing3.png";
    const url4 = "https://image.tmdb.org/t/p/w500/ok.png";

    mockProviderFetch
      .mockResolvedValueOnce(makeImgResponse(404))
      .mockResolvedValueOnce(makeImgResponse(404))
      .mockResolvedValueOnce(makeImgResponse(404))
      .mockResolvedValueOnce(makeImgResponse(200));

    for (const u of [url1, url2, url3]) {
      const res = await GET(new Request(`http://localhost/api/image?url=${encodeURIComponent(u)}`));
      expect(res.status).toBe(502);
    }

    const okRes = await GET(new Request(`http://localhost/api/image?url=${encodeURIComponent(url4)}`));
    expect(okRes.status).toBe(200);
    expect(mockProviderFetch).toHaveBeenCalledTimes(4);
  });

  it("trips circuit breaker on 503 and resets failure count after cooldown", async () => {
    const u1 = "https://lain.bgm.tv/pic/cover/1.png";
    const u2 = "https://lain.bgm.tv/pic/cover/2.png";
    const u3 = "https://lain.bgm.tv/pic/cover/3.png";
    const u4 = "https://lain.bgm.tv/pic/cover/4.png";
    const u5 = "https://lain.bgm.tv/pic/cover/5.png";

    mockProviderFetch
      .mockResolvedValueOnce(makeImgResponse(503))
      .mockResolvedValueOnce(makeImgResponse(503))
      .mockResolvedValueOnce(makeImgResponse(503))
      .mockResolvedValueOnce(makeImgResponse(503))
      .mockResolvedValueOnce(makeImgResponse(200));

    for (const u of [u1, u2, u3]) {
      const res = await GET(new Request(`http://localhost/api/image?url=${encodeURIComponent(u)}`));
      expect(res.status).toBe(502);
    }

    // 4th call should be short-circuited without calling providerFetch
    const blockedRes = await GET(new Request(`http://localhost/api/image?url=${encodeURIComponent(u4)}`));
    expect(blockedRes.status).toBe(502);
    expect(mockProviderFetch).toHaveBeenCalledTimes(3);

    // Advance past 60s block window: failure counter is reset, so a single 503 does not re-trip
    vi.advanceTimersByTime(61_000);
    const singleFailRes = await GET(new Request(`http://localhost/api/image?url=${encodeURIComponent(u4)}`));
    expect(singleFailRes.status).toBe(502);
    expect(mockProviderFetch).toHaveBeenCalledTimes(4);

    // Next request still goes through and succeeds
    const recoveredRes = await GET(new Request(`http://localhost/api/image?url=${encodeURIComponent(u5)}`));
    expect(recoveredRes.status).toBe(200);
    expect(mockProviderFetch).toHaveBeenCalledTimes(5);
  });
});
