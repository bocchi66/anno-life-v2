import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import type { NextResponse } from "next/server";
import { getDb, schema, type DB } from "@/db";
import type { ApiToken } from "@/db/schema";
import { fail } from "@/lib/api";
import { readSessionToken, SESSION_COOKIE } from "@/lib/auth-token";
import { getSessionVersion } from "@/lib/password";
import type { ApiTokenScope } from "@/lib/validation";

export const API_TOKEN_PREFIX = "anon_pat_";

export interface PublicApiToken {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: string[];
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

export function hashApiToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function generateApiToken(): {
  rawToken: string;
  tokenPrefix: string;
  tokenHash: string;
} {
  const prefixId = randomBytes(4).toString("hex");
  const secret = randomBytes(32).toString("base64url");
  const tokenPrefix = `${API_TOKEN_PREFIX}${prefixId}`;
  const rawToken = `${tokenPrefix}_${secret}`;
  return {
    rawToken,
    tokenPrefix,
    tokenHash: hashApiToken(rawToken),
  };
}

export function toPublicApiToken(row: ApiToken): PublicApiToken {
  return {
    id: row.id,
    name: row.name,
    tokenPrefix: row.tokenPrefix,
    scopes: row.scopes,
    lastUsedAt: row.lastUsedAt ?? null,
    expiresAt: row.expiresAt ?? null,
    revokedAt: row.revokedAt ?? null,
    createdAt: row.createdAt,
  };
}

export async function createApiToken(
  input: {
    name: string;
    scopes: ApiTokenScope[];
    expiresInDays?: number | null;
  },
  dbArg?: DB,
): Promise<{ token: string; record: PublicApiToken }> {
  const db = dbArg ?? (await getDb());
  const { rawToken, tokenPrefix, tokenHash } = generateApiToken();
  const expiresAt =
    typeof input.expiresInDays === "number" && input.expiresInDays > 0
      ? new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

  const [created] = await db
    .insert(schema.apiTokens)
    .values({
      name: input.name,
      tokenPrefix,
      tokenHash,
      scopes: [...new Set(input.scopes)],
      expiresAt,
    })
    .returning();

  return {
    token: rawToken,
    record: toPublicApiToken(created),
  };
}

export async function listApiTokens(dbArg?: DB): Promise<PublicApiToken[]> {
  const db = dbArg ?? (await getDb());
  const rows = await db
    .select()
    .from(schema.apiTokens)
    .orderBy(desc(schema.apiTokens.createdAt));
  return rows.map(toPublicApiToken);
}

export async function revokeApiToken(id: string, dbArg?: DB): Promise<PublicApiToken | null> {
  const db = dbArg ?? (await getDb());
  const [existing] = await db
    .select()
    .from(schema.apiTokens)
    .where(eq(schema.apiTokens.id, id))
    .limit(1);

  if (!existing) return null;
  if (existing.revokedAt) return toPublicApiToken(existing);

  const [updated] = await db
    .update(schema.apiTokens)
    .set({ revokedAt: new Date() })
    .where(eq(schema.apiTokens.id, id))
    .returning();

  return updated ? toPublicApiToken(updated) : null;
}

export type VerifyApiTokenResult =
  | { ok: true; token: PublicApiToken }
  | { ok: false; status: 401 | 403; code: "UNAUTHORIZED" | "FORBIDDEN"; message: string };

export async function verifyApiToken(
  rawToken: string,
  requiredScope: ApiTokenScope,
  dbArg?: DB,
): Promise<VerifyApiTokenResult> {
  const trimmed = rawToken.trim();
  if (!trimmed.startsWith(API_TOKEN_PREFIX) || trimmed.length < 20) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", message: "无效的 API Token" };
  }

  const db = dbArg ?? (await getDb());
  const candidateHash = hashApiToken(trimmed);
  const [row] = await db
    .select()
    .from(schema.apiTokens)
    .where(eq(schema.apiTokens.tokenHash, candidateHash))
    .limit(1);

  if (!row) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", message: "无效的 API Token" };
  }

  const candidateBuf = Buffer.from(candidateHash, "hex");
  const storedBuf = Buffer.from(row.tokenHash, "hex");
  if (candidateBuf.length !== storedBuf.length || !timingSafeEqual(candidateBuf, storedBuf)) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", message: "无效的 API Token" };
  }

  if (row.revokedAt) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", message: "API Token 已被吊销" };
  }

  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", message: "API Token 已过期" };
  }

  if (!row.scopes.includes(requiredScope)) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: `该 API Token 缺少权限：${requiredScope}`,
    };
  }

  try {
    await db
      .update(schema.apiTokens)
      .set({ lastUsedAt: new Date() })
      .where(eq(schema.apiTokens.id, row.id));
  } catch {
    // Updating lastUsedAt must not break authenticated API requests.
  }

  return { ok: true, token: toPublicApiToken(row) };
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

export function extractCookieValue(request: Request, name: string): string | null {
  const raw = request.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key !== name) continue;
    const val = part.slice(idx + 1).trim();
    try {
      return decodeURIComponent(val);
    } catch {
      return val;
    }
  }
  return null;
}

export type V1AuthResult =
  | { ok: true; mode: "token"; token: PublicApiToken }
  | { ok: true; mode: "session" }
  | { ok: false; response: NextResponse };

export async function authenticateV1Request(
  request: Request,
  requiredScope: ApiTokenScope,
  dbArg?: DB,
): Promise<V1AuthResult> {
  const authHeader = request.headers.get("authorization");
  if (authHeader && /^Bearer\s+/i.test(authHeader.trim())) {
    const bearer = extractBearerToken(request);
    if (!bearer) {
      return { ok: false, response: fail("UNAUTHORIZED", "无效的 API Token", 401) };
    }
    const verified = await verifyApiToken(bearer, requiredScope, dbArg);
    if (!verified.ok) {
      return {
        ok: false,
        response: fail(verified.code, verified.message, verified.status),
      };
    }
    return { ok: true, mode: "token", token: verified.token };
  }

  const sessionToken = extractCookieValue(request, SESSION_COOKIE);
  const session = await readSessionToken(sessionToken);
  if (session) {
    try {
      const currentVersion = await getSessionVersion(dbArg);
      if ((session.v ?? 0) === currentVersion) {
        return { ok: true, mode: "session" };
      }
    } catch {
      return {
        ok: false,
        response: fail("UNAUTHORIZED", "会话校验失败，请重新登录", 401),
      };
    }
  }

  return {
    ok: false,
    response: fail("UNAUTHORIZED", "需要有效的 API Token 或登录会话", 401),
  };
}
