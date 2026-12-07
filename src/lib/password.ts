import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getSessionSecret } from "./auth-token";

const PASSWORD_HASH_KEY = "security.admin_password_hash";

export const DEFAULT_ADMIN_PASSWORD = "anonlife";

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

async function storedPasswordHash(): Promise<string | null> {
  try {
    const db = await getDb();
    const rows = await db
      .select()
      .from(schema.settings)
      .where(eq(schema.settings.key, PASSWORD_HASH_KEY))
      .limit(1);
    const value = rows[0]?.value as { hash?: string } | undefined;
    return value?.hash ?? null;
  } catch {
    return null;
  }
}

export async function verifyAdminPassword(password: string): Promise<boolean> {
  if (!password) return false;

  // A password changed in-app wins over the environment variables, otherwise
  // the Settings form would silently stop working whenever ADMIN_PASSWORD_HASH
  // is also present.
  const dbHash = await storedPasswordHash();
  if (dbHash) return verifyPasswordHash(password, dbHash);

  const configuredHash = process.env.ADMIN_PASSWORD_HASH?.trim();
  if (configuredHash) return verifyPasswordHash(password, configuredHash);

  const configured = process.env.ADMIN_PASSWORD ?? DEFAULT_ADMIN_PASSWORD;
  const a = Buffer.from(password);
  const b = Buffer.from(configured);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function updateAdminPassword(nextPassword: string): Promise<void> {
  const db = await getDb();
  const hash = hashPassword(nextPassword);
  await db
    .insert(schema.settings)
    .values({ key: PASSWORD_HASH_KEY, value: { hash }, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { value: { hash }, updatedAt: new Date() },
    });
}

export function passwordIsDefault(): boolean {
  return !process.env.ADMIN_PASSWORD_HASH && !process.env.ADMIN_PASSWORD;
}

/** True only when neither env vars nor the database hold a custom password. */
export async function passwordIsDefaultAsync(): Promise<boolean> {
  if (process.env.ADMIN_PASSWORD_HASH || process.env.ADMIN_PASSWORD) return false;
  return !(await storedPasswordHash());
}

/**
 * In-memory brute-force protection for the single login form.
 * Resets automatically; the whole app is single-user and self-hosted.
 */
interface AttemptBucket {
  count: number;
  first: number;
}

const attempts = new Map<string, AttemptBucket>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 8;

export function loginRateLimited(key: string): boolean {
  const bucket = attempts.get(key);
  if (!bucket) return false;
  if (Date.now() - bucket.first > WINDOW_MS) {
    attempts.delete(key);
    return false;
  }
  return bucket.count >= MAX_ATTEMPTS;
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  const bucket = attempts.get(key);
  if (!bucket || now - bucket.first > WINDOW_MS) {
    attempts.set(key, { count: 1, first: now });
    return;
  }
  bucket.count += 1;
}

export function clearLoginFailures(key: string): void {
  attempts.delete(key);
}

export function sessionSecretSource(): "env" | "derived" {
  return process.env.SESSION_SECRET?.trim() ? "env" : "derived";
}

export { getSessionSecret };
