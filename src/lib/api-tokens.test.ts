import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
import { createSessionToken, SESSION_COOKIE } from "@/lib/auth-token";
import {
  API_TOKEN_PREFIX,
  authenticateV1Request,
  createApiToken,
  generateApiToken,
  hashApiToken,
  listApiTokens,
  revokeApiToken,
  verifyApiToken,
} from "./api-tokens";

describe("api-tokens unit helpers", () => {
  it("generates prefixed tokens and deterministic SHA-256 hashes", () => {
    const first = generateApiToken();
    const second = generateApiToken();

    expect(first.rawToken.startsWith(API_TOKEN_PREFIX)).toBe(true);
    expect(first.tokenPrefix).toMatch(/^anon_pat_[0-9a-f]{8}$/);
    expect(first.rawToken.startsWith(`${first.tokenPrefix}_`)).toBe(true);
    expect(first.tokenHash).toBe(hashApiToken(first.rawToken));
    expect(first.tokenHash).not.toBe(second.tokenHash);
  });
});

describe("api-tokens database integration & v1 auth", () => {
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

  it("creates, lists without hash, verifies scopes, updates lastUsedAt, and revokes", async () => {
    const created = await createApiToken(
      {
        name: "iOS 快捷指令",
        scopes: ["read", "memos:write"],
      },
      db,
    );

    expect(created.record.name).toBe("iOS 快捷指令");
    expect("tokenHash" in created.record).toBe(false);

    const list = await listApiTokens(db);
    expect(list.some((t) => t.id === created.record.id)).toBe(true);

    // Valid token + authorized scope
    const okRes = await verifyApiToken(created.token, "memos:write", db);
    expect(okRes.ok).toBe(true);

    const [stored] = await db
      .select()
      .from(schema.apiTokens)
      .where(eq(schema.apiTokens.id, created.record.id))
      .limit(1);
    expect(stored?.lastUsedAt).not.toBeNull();

    // Valid token + missing scope -> 403
    const forbiddenRes = await verifyApiToken(created.token, "tasks:write", db);
    expect(forbiddenRes.ok).toBe(false);
    if (!forbiddenRes.ok) {
      expect(forbiddenRes.status).toBe(403);
      expect(forbiddenRes.code).toBe("FORBIDDEN");
    }

    // Wrong token -> 401
    const wrongRes = await verifyApiToken(`${API_TOKEN_PREFIX}deadbeef_not_a_real_secret`, "read", db);
    expect(wrongRes.ok).toBe(false);
    if (!wrongRes.ok) {
      expect(wrongRes.status).toBe(401);
    }

    // Revoke -> subsequent verify fails with 401
    const revoked = await revokeApiToken(created.record.id, db);
    expect(revoked?.revokedAt).not.toBeNull();

    const afterRevoke = await verifyApiToken(created.token, "read", db);
    expect(afterRevoke.ok).toBe(false);
    if (!afterRevoke.ok) {
      expect(afterRevoke.status).toBe(401);
    }
  });

  it("rejects expired tokens", async () => {
    const raw = `${API_TOKEN_PREFIX}12345678_${"a".repeat(32)}`;
    await db.insert(schema.apiTokens).values({
      name: "Expired Token",
      tokenPrefix: `${API_TOKEN_PREFIX}12345678`,
      tokenHash: hashApiToken(raw),
      scopes: ["read"],
      expiresAt: new Date(Date.now() - 60_000),
    });

    const res = await verifyApiToken(raw, "read", db);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(401);
      expect(res.message).toContain("过期");
    }
  });

  it("authenticates /api/v1 requests via Bearer token or session cookie without silent fallback", async () => {
    const created = await createApiToken(
      {
        name: "Raycast",
        scopes: ["read", "tasks:write"],
      },
      db,
    );
    const { token: sessionToken } = await createSessionToken();

    // 1. Valid Bearer token
    const bearerReq = new Request("http://localhost/api/v1/tasks", {
      headers: { Authorization: `Bearer ${created.token}` },
    });
    const bearerAuth = await authenticateV1Request(bearerReq, "tasks:write", db);
    expect(bearerAuth.ok).toBe(true);
    if (bearerAuth.ok) expect(bearerAuth.mode).toBe("token");

    // 2. Invalid Bearer token even WITH a valid session cookie must fail 401
    const invalidBearerWithCookie = new Request("http://localhost/api/v1/tasks", {
      headers: {
        Authorization: `Bearer ${API_TOKEN_PREFIX}00000000_wrongsecretvalue`,
        Cookie: `${SESSION_COOKIE}=${encodeURIComponent(sessionToken)}`,
      },
    });
    const rejected = await authenticateV1Request(invalidBearerWithCookie, "read", db);
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) expect(rejected.response.status).toBe(401);

    // 3. No Bearer header, valid session cookie -> session mode
    const cookieReq = new Request("http://localhost/api/v1/tasks", {
      headers: { Cookie: `${SESSION_COOKIE}=${encodeURIComponent(sessionToken)}` },
    });
    const cookieAuth = await authenticateV1Request(cookieReq, "tasks:write", db);
    expect(cookieAuth.ok).toBe(true);
    if (cookieAuth.ok) expect(cookieAuth.mode).toBe("session");

    // 4. Neither Bearer nor Cookie -> 401
    const anonReq = new Request("http://localhost/api/v1/tasks");
    const anonAuth = await authenticateV1Request(anonReq, "read", db);
    expect(anonAuth.ok).toBe(false);
    if (!anonAuth.ok) expect(anonAuth.response.status).toBe(401);
  });
});
