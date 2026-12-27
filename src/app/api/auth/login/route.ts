import { NextResponse } from "next/server";
import { z } from "zod";
import { startSession } from "@/lib/session";
import {
  loginRateLimited,
  recordLoginFailure,
  clearLoginFailures,
  resolveClientIp,
  verifyAdminPassword,
} from "@/lib/password";
import { fail } from "@/lib/api";

const schema = z.object({ password: z.string().min(1) });

export async function POST(request: Request) {
  const ip = resolveClientIp(request);

  if (loginRateLimited(ip)) {
    return fail("RATE_LIMITED", "尝试次数过多，请 10 分钟后再试", 429);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("BAD_REQUEST", "请求体不是合法的 JSON", 400);
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail("VALIDATION_ERROR", "请输入密码", 422);

  let valid = false;
  try {
    valid = await verifyAdminPassword(parsed.data.password);
  } catch (error) {
    console.error("[auth.login] database unavailable", error);
    return fail("SERVICE_UNAVAILABLE", "数据库暂不可用，请稍后重试", 503);
  }

  if (!valid) {
    recordLoginFailure(ip);
    return fail("INVALID_PASSWORD", "密码不正确", 401);
  }

  clearLoginFailures(ip);
  const secure =
    new URL(request.url).protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https";
  await startSession(secure);
  return NextResponse.json({ data: { ok: true }, error: null, meta: null });
}
