/**
 * Stateless, HMAC-signed session tokens.
 * Uses Web Crypto only so this module is safe inside edge middleware.
 */

export const SESSION_COOKIE = "anon_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function getSessionSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    `anon-life::${process.env.ADMIN_PASSWORD_HASH ?? process.env.ADMIN_PASSWORD ?? "anonlife"}`
  );
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, "="));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

let cachedHmacKey: { secret: string; promise: Promise<CryptoKey> } | null = null;

async function key(secret: string): Promise<CryptoKey> {
  if (!cachedHmacKey || cachedHmacKey.secret !== secret) {
    cachedHmacKey = {
      secret,
      promise: crypto.subtle.importKey(
        "raw",
        encoder.encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign", "verify"],
      ),
    };
  }
  return cachedHmacKey.promise;
}

export async function createSessionToken(
  ttlSeconds = SESSION_TTL_SECONDS,
  sessionVersion = 0,
): Promise<{ token: string; expiresAt: Date }> {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: "owner",
    iat: now,
    exp: now + ttlSeconds,
    v: sessionVersion,
    n: crypto.randomUUID().slice(0, 8),
  };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign("HMAC", await key(getSessionSecret()), encoder.encode(body));
  return {
    token: `${body}.${toBase64Url(new Uint8Array(signature))}`,
    expiresAt: new Date((now + ttlSeconds) * 1000),
  };
}

export interface SessionPayload {
  sub: string;
  iat: number;
  exp: number;
  v?: number;
  n?: string;
}

export async function readSessionToken(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token) return null;
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  try {
    const valid = await crypto.subtle.verify(
      "HMAC",
      await key(getSessionSecret()),
      fromBase64Url(signature) as unknown as BufferSource,
      encoder.encode(body),
    );
    if (!valid) return null;
    const payload = JSON.parse(decoder.decode(fromBase64Url(body))) as SessionPayload;
    if (typeof payload.exp !== "number" || payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}
