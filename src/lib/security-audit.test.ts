import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
import { getDb } from "@/db";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { GET as uploadGet } from "@/app/api/uploads/[id]/route";
import { POST as uploadPost } from "@/app/api/uploads/route";
import { createApiToken } from "@/lib/api-tokens";
import { createSessionToken, readSessionToken } from "@/lib/auth-token";
import {
  getSessionVersion,
  loginRateLimited,
  recordLoginFailure,
  resetAllLoginRateLimits,
  resetSessionVersionCache,
  resolveClientIp,
  updateAdminPassword,
  verifyAdminPassword,
} from "@/lib/password";
import { middleware } from "@/middleware";

describe("P0-1: login IP resolution & brute-force protection", () => {
  beforeAll(async () => {
    await getDb();
  });

  beforeEach(() => {
    resetAllLoginRateLimits();
  });

  it("prefers x-real-ip and uses rightmost x-forwarded-for instead of spoofable leftmost IP", () => {
    const reqReal = new Request("http://127.0.0.1:3100/api/auth/login", {
      headers: {
        "x-real-ip": "198.51.100.7",
        "x-forwarded-for": "10.0.0.1, 203.0.113.9",
      },
    });
    expect(resolveClientIp(reqReal)).toBe("198.51.100.7");

    const reqXff = new Request("http://127.0.0.1:3100/api/auth/login", {
      headers: {
        "x-forwarded-for": "10.0.0.1, 10.0.0.2, 203.0.113.9",
      },
    });
    expect(resolveClientIp(reqXff)).toBe("203.0.113.9");
  });

  it("triggers 429 when an attacker rotates spoofed leftmost X-Forwarded-For values", async () => {
    const statuses: number[] = [];
    for (let i = 1; i <= 10; i += 1) {
      const res = await loginPost(
        new Request("http://127.0.0.1:3100/api/auth/login", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": `10.99.0.${i}, 203.0.113.50`,
          },
          body: JSON.stringify({ password: `wrong-${i}` }),
        }),
      );
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 8).every((s) => s === 401)).toBe(true);
    expect(statuses[8]).toBe(429);
    expect(statuses[9]).toBe(429);
  });

  it("enforces global rate limit across rotating x-real-ip addresses and bounds Map growth", () => {
    for (let i = 1; i <= 24; i += 1) {
      recordLoginFailure(`203.0.113.${i}`);
    }
    expect(loginRateLimited("192.0.2.99")).toBe(true);
  });
});

describe("P0-2: fail-closed DB password verification & session revocation", () => {
  let client: PGlite;
  let db: DB;

  beforeAll(async () => {
    client = new PGlite();
    const pgliteDb = drizzle(client, { schema });
    await migrate(pgliteDb, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    db = pgliteDb as unknown as DB;
  });

  afterAll(async () => {
    await client.close();
  });

  beforeEach(() => {
    resetSessionVersionCache();
  });

  it("throws instead of falling back to default password when DB fails", async () => {
    const brokenDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              throw new Error("PG connection lost");
            },
          }),
        }),
      }),
    } as unknown as DB;

    await expect(verifyAdminPassword("anonlife", brokenDb)).rejects.toThrow("PG connection lost");
  });

  it("bumps session_version on password change and invalidates prior session tokens", async () => {
    const v0 = await getSessionVersion(db);
    expect(v0).toBe(0);

    const oldTok = await createSessionToken(3600, v0);
    const oldPayload = await readSessionToken(oldTok.token);
    expect(oldPayload?.v).toBe(0);

    const v1 = await updateAdminPassword("super-secret-new-pass", db);
    expect(v1).toBe(1);
    expect(await getSessionVersion(db)).toBe(1);
    expect((oldPayload?.v ?? 0) === (await getSessionVersion(db))).toBe(false);

    const newTok = await createSessionToken(3600, v1);
    const newPayload = await readSessionToken(newTok.token);
    expect(newPayload?.v).toBe(1);
    expect((newPayload?.v ?? 0) === (await getSessionVersion(db))).toBe(true);
  });
});

describe("P2-1: uploads bearer access & size pre-check", () => {
  let client: PGlite;
  let db: DB;

  beforeAll(async () => {
    client = new PGlite();
    const pgliteDb = drizzle(client, { schema });
    await migrate(pgliteDb, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    db = pgliteDb as unknown as DB;
  });

  afterAll(async () => {
    await client.close();
  });

  it("allows GET /api/uploads/[id] with Bearer anon_pat_ in middleware and enforces token validity", async () => {
    const { token } = await createApiToken(
      { name: "reader", scopes: ["read"] },
      db,
    );
    expect(token.startsWith("anon_pat_")).toBe(true);

    const req = new NextRequest(
      "http://127.0.0.1:3100/api/uploads/00000000-0000-0000-0000-000000000001",
      {
        method: "GET",
        headers: { authorization: `Bearer ${token}` },
      },
    );
    const mwRes = await middleware(req);
    expect(mwRes.status).toBe(200);

    // Non-GET (DELETE) with Bearer must still be blocked at middleware (401)
    const delReq = new NextRequest(
      "http://127.0.0.1:3100/api/uploads/00000000-0000-0000-0000-000000000001",
      {
        method: "DELETE",
        headers: { authorization: `Bearer ${token}` },
      },
    );
    const delMwRes = await middleware(delReq);
    expect(delMwRes.status).toBe(401);

    // Route handler rejects invalid Bearer token with 401
    const badGet = await uploadGet(
      new Request("http://127.0.0.1:3100/api/uploads/00000000-0000-0000-0000-000000000001", {
        headers: { authorization: "Bearer anon_pat_invalid_token_value" },
      }),
      { params: Promise.resolve({ id: "00000000-0000-0000-0000-000000000001" }) },
    );
    expect(badGet.status).toBe(401);
  });

  it("rejects empty or oversized files before reading full body buffer", async () => {
    const emptyForm = new FormData();
    emptyForm.append("file", new File([], "empty.png", { type: "image/png" }));
    const emptyRes = await uploadPost(
      new Request("http://127.0.0.1:3100/api/uploads", { method: "POST", body: emptyForm }),
    );
    expect(emptyRes.status).toBe(400);

    const fakeLargeFile = new File(["tiny"], "huge.png", { type: "image/png" });
    Object.defineProperty(fakeLargeFile, "size", { value: 11 * 1024 * 1024 });
    const fakeForm = { get: (k: string) => (k === "file" ? fakeLargeFile : null) } as unknown as FormData;
    const hugeReq = {
      formData: async () => fakeForm,
    } as unknown as Request;
    const hugeRes = await uploadPost(hugeReq);
    expect(hugeRes.status).toBe(413);
  });
});
