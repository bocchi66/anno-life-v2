import { NextResponse } from "next/server";
import { ZodError } from "zod";

export interface ApiMeta {
  page?: number;
  total?: number;
  pageSize?: number;
  [key: string]: unknown;
}

export function ok<T>(data: T, meta: ApiMeta | null = null, status = 200) {
  return NextResponse.json({ data, error: null, meta }, { status });
}

export function fail(code: string, message: string, status = 400, meta: ApiMeta | null = null) {
  return NextResponse.json({ data: null, error: { code, message }, meta }, { status });
}

export function handleRouteError(error: unknown) {
  if (error instanceof ZodError) {
    return fail("VALIDATION_ERROR", error.issues.map((i) => i.message).join("；") || "参数校验失败", 422);
  }
  const message = error instanceof Error ? error.message : "未知错误";
  const status = /未配置|not configured/i.test(message) ? 424 : 500;
  console.error("[api]", error);
  return fail(status === 424 ? "PROVIDER_NOT_CONFIGURED" : "INTERNAL_ERROR", message, status);
}

export async function readJson<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new Error("请求体不是合法的 JSON");
  }
}
