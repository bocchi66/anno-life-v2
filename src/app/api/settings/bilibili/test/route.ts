import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { rejectRevokedSession } from "@/lib/session";
import { getBilibiliCookie } from "@/lib/settings";
import { TikHubError, verifyBilibiliCookie } from "@/lib/tikhub";

export async function POST(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const body = await readJson<{ cookie?: unknown }>(request).catch(() => ({ cookie: undefined }));
    const draftCookie = typeof body?.cookie === "string" ? body.cookie.trim() : "";
    const cookie = draftCookie && !draftCookie.includes("•") ? draftCookie : await getBilibiliCookie();

    if (!cookie) {
      return fail("BILIBILI_COOKIE_MISSING", "请先输入或保存 B 站 Cookie", 400);
    }

    const result = await verifyBilibiliCookie(cookie);
    return ok(result);
  } catch (error) {
    if (error instanceof TikHubError) {
      return fail(error.code, error.message, error.status);
    }
    return handleRouteError(error);
  }
}
