import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import { getSessionSecret } from "./auth-token";

const PASSWORD_HASH_KEY = "security.admin_password_hash";
const SESSION_VERSION_KEY = "security.session_version";

export const DEFAULT_ADMIN_PASSWORD = "anonlife";

const SESSION_VERSION_CACHE_MS = 30_000;
let cachedSessionVersion: { value: number; expiresAt: number } | null = null;

export function resetSessionVersionCache(): void {
  cachedSessionVersion = null;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export function verifyPasswordHash(password: string, stored: string): boolean {
  try {
    const [scheme, salt, hash] = stored.split("$");
    if (scheme !== "scrypt" || !salt || !hash) return false;
    const expected = Buffer.from(hash, "base64url");
    const actual = scryptSync(password, Buffer.from(salt, "base64url"), expected.length);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

async function storedPasswordHash(dbArg?: DB): Promise<string | null> {
  const db = dbArg ?? (await getDb());
  const rows = await db
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.key, PASSWORD_HASH_KEY))
    .limit(1);
  const value = rows[0]?.value as { hash?: string } | undefined;
  return value?.hash ?? null;
}

export async function verifyAdminPassword(password: string, dbArg?: DB): Promise<boolean> {
  if (!password) return false;

  // Fail closed on DB failure: never silently fall back to env/default password
  // if storedPasswordHash() throws.
  const dbHash = await storedPasswordHash(dbArg);
  if (dbHash) return verifyPasswordHash(password, dbHash);

  const configuredHash = process.env.ADMIN_PASSWORD_HASH?.trim();
  if (configuredHash) return verifyPasswordHash(password, configuredHash);

  const configured = process.env.ADMIN_PASSWORD ?? DEFAULT_ADMIN_PASSWORD;
  const a = Buffer.from(password);
  const b = Buffer.from(configured);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function getSessionVersion(dbArg?: DB): Promise<number> {
  if (!dbArg && cachedSessionVersion && Date.now() < cachedSessionVersion.expiresAt) {
    return cachedSessionVersion.value;
  }
  const db = dbArg ?? (await getDb());
  const rows = await db
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.key, SESSION_VERSION_KEY))
    .limit(1);
  const raw = (rows[0]?.value as { v?: unknown } | undefined)?.v;
  const version = typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 0;
  if (!dbArg) {
    cachedSessionVersion = {
      value: version,
      expiresAt: Date.now() + SESSION_VERSION_CACHE_MS,
    };
  }
  return version;
}

export async function bumpSessionVersion(dbArg?: DB): Promise<number> {
  const db = dbArg ?? (await getDb());
  const [row] = await db
    .insert(schema.settings)
    .values({
      key: SESSION_VERSION_KEY,
      value: { v: 1 },
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: {
        value: sql`jsonb_build_object('v', coalesce((${schema.settings.value}->>'v')::int, 0) + 1)`,
        updatedAt: new Date(),
      },
    })
    .returning();
  const raw = (row?.value as { v?: unknown } | undefined)?.v;
  const next = typeof raw === "number" && Number.isFinite(raw) ? Math.floor(raw) : 1;
  if (!dbArg) {
    cachedSessionVersion = {
      value: next,
      expiresAt: Date.now() + SESSION_VERSION_CACHE_MS,
    };
  }
  return next;
}

export async function updateAdminPassword(nextPassword: string, dbArg?: DB): Promise<number> {
  const db = dbArg ?? (await getDb());
  const hash = hashPassword(nextPassword);
  await db
    .insert(schema.settings)
    .values({ key: PASSWORD_HASH_KEY, value: { hash }, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { value: { hash }, updatedAt: new Date() },
    });
  return bumpSessionVersion(db);
}

export function passwordIsDefault(): boolean {
  return !process.env.ADMIN_PASSWORD_HASH && !process.env.ADMIN_PASSWORD;
}

/** True only when neither env vars nor the database hold a custom password. */
export async function passwordIsDefaultAsync(): Promise<boolean> {
  if (process.env.ADMIN_PASSWORD_HASH || process.env.ADMIN_PASSWORD) return false;
  try {
    return !(await storedPasswordHash());
  } catch {
    return false;
  }
}

/**
 * In-memory brute-force protection for the single login form.
 * Enforces both per-IP and global failure windows, with bounded Map size.
 */
interface AttemptBucket {
  count: number;
  first: number;
}

const attempts = new Map<string, AttemptBucket>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const GLOBAL_KEY = "__global__";
const GLOBAL_MAX_ATTEMPTS = 24;
const MAX_TRACKED_IPS = 2000;

function isBucketLimited(key: string, limit: number, now: number): boolean {
  const bucket = attempts.get(key);
  if (!bucket) return false;
  if (now - bucket.first > WINDOW_MS) {
    attempts.delete(key);
    return false;
  }
  return bucket.count >= limit;
}

function incrementBucket(key: string, now: number): void {
  const bucket = attempts.get(key);
  if (!bucket || now - bucket.first > WINDOW_MS) {
    attempts.set(key, { count: 1, first: now });
    return;
  }
  bucket.count += 1;
}

function pruneAttempts(now: number): void {
  for (const [k, b] of attempts.entries()) {
    if (now - b.first > WINDOW_MS) {
      attempts.delete(k);
    }
  }
  if (attempts.size < MAX_TRACKED_IPS) return;
  for (const k of attempts.keys()) {
    if (attempts.size < MAX_TRACKED_IPS) break;
    if (k !== GLOBAL_KEY) attempts.delete(k);
  }
}

export function loginRateLimited(key: string): boolean {
  const now = Date.now();
  return (
    isBucketLimited(key, MAX_ATTEMPTS, now) ||
    isBucketLimited(GLOBAL_KEY, GLOBAL_MAX_ATTEMPTS, now)
  );
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  if (!attempts.has(key) && attempts.size >= MAX_TRACKED_IPS) {
    pruneAttempts(now);
  }
  incrementBucket(key, now);
  incrementBucket(GLOBAL_KEY, now);
}

export function clearLoginFailures(key: string): void {
  attempts.delete(key);
  attempts.delete(GLOBAL_KEY);
}

export function resetAllLoginRateLimits(): void {
  attempts.clear();
}

/**
 * Resolve client IP behind Nginx/BaoTa reverse proxy without trusting
 * user-controlled leftmost X-Forwarded-For entries.
 */
export function resolveClientIp(request: Request): string {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const rightmost = parts.at(-1);
    if (rightmost) return rightmost;
  }

  return "local";
}

export function sessionSecretSource(): "env" | "derived" {
  return process.env.SESSION_SECRET?.trim() ? "env" : "derived";
}

export { getSessionSecret };
