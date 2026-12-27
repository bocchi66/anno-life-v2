import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { fail } from "./api";
import {
  createSessionToken,
  readSessionToken,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
} from "./auth-token";
import { getSessionVersion } from "./password";

const withRequestCache = <T extends (...args: never[]) => unknown>(fn: T): T =>
  typeof cache === "function" ? cache(fn) : fn;

export const getSession = withRequestCache(async () => {
  const store = await cookies();
  const payload = await readSessionToken(store.get(SESSION_COOKIE)?.value);
  if (!payload) return null;
  try {
    const currentVersion = await getSessionVersion();
    if ((payload.v ?? 0) !== currentVersion) return null;
  } catch {
    return null;
  }
  return payload;
});

export async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

export async function startSession(secure = false, versionOverride?: number) {
  const version = versionOverride ?? (await getSessionVersion().catch(() => 0));
  const { token, expiresAt } = await createSessionToken(SESSION_TTL_SECONDS, version);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires: expiresAt,
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function endSession() {
  const store = await cookies();
  store.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Reject requests carrying a cookie session whose version was invalidated
 * (e.g. after a password change). Leaves headerless internal/test calls untouched.
 */
export async function rejectRevokedSession(request: Request): Promise<NextResponse | null> {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;
  let rawToken: string | undefined;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === SESSION_COOKIE) {
      const val = part.slice(idx + 1).trim();
      try {
        rawToken = decodeURIComponent(val);
      } catch {
        rawToken = val;
      }
      break;
    }
  }
  if (!rawToken) return null;

  const payload = await readSessionToken(rawToken);
  if (!payload) {
    return fail("UNAUTHORIZED", "会话已失效，请重新登录", 401);
  }
  try {
    const currentVersion = await getSessionVersion();
    if ((payload.v ?? 0) !== currentVersion) {
      return fail("UNAUTHORIZED", "会话已失效，请重新登录", 401);
    }
  } catch {
    return fail("UNAUTHORIZED", "会话校验失败，请重新登录", 401);
  }
  return null;
}
