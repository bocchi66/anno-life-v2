import { NextResponse } from "next/server";
import { z } from "zod";
import { startSession } from "@/lib/session";
import { loginRateLimited, recordLoginFailure, clearLoginFailures, verifyAdminPassword } from "@/lib/password";
import { fail } from "@/lib/api";

const schema = z.object({ password: z.string().min(1) });

export async function POST(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local";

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

  const valid = await verifyAdminPassword(parsed.data.password);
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
