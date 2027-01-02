import { NextResponse, type NextRequest } from "next/server";
import { readSessionToken, SESSION_COOKIE } from "@/lib/auth-token";

const PUBLIC_PREFIXES = [
  "/login",
  "/api/auth/login",
  "/api/health",
  "/api/image",
  "/manifest.webmanifest",
  "/sw.js",
  "/icons/",
  "/fonts/",
  "/wallpapers/",
  "/logo.svg",
  "/favicon.ico",
];

function isPublic(pathname: string) {
  return PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix));
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Short-circuit public assets/endpoints (/api/image, /icons, /fonts, /api/health, etc.)
  // before running WebCrypto HMAC verification. Only /login checks session to redirect signed-in users.
  if (isPublic(pathname)) {
    if (pathname === "/login") {
      const token = request.cookies.get(SESSION_COOKIE)?.value;
      const session = await readSessionToken(token);
      if (session) {
        return NextResponse.redirect(new URL("/", request.url));
      }
    }
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const session = await readSessionToken(token);

  if (!session) {
    const isBearerPat = /^Bearer\s+anon_pat_/i.test((request.headers.get("authorization") ?? "").trim());
    if (
      isBearerPat &&
      (pathname === "/api/v1" ||
        pathname.startsWith("/api/v1/") ||
        (request.method === "GET" && pathname.startsWith("/api/uploads/")))
    ) {
      return NextResponse.next();
    }
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { data: null, error: { code: "UNAUTHORIZED", message: "需要登录" }, meta: null },
        { status: 401 },
      );
    }
    const loginUrl = new URL("/login", request.url);
    if (pathname !== "/") loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
