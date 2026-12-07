import { getExistingExternalKeys } from "@/lib/items";
import { fail, handleRouteError, ok } from "@/lib/api";
import { searchAllTypes } from "@/providers";
import { mediaTypeSchema } from "@/lib/validation";
import type { MediaType, ProviderId } from "@/db/schema";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const query = url.searchParams.get("q")?.trim() ?? "";
    const typesRaw = url.searchParams.get("types");
    const typeRaw = url.searchParams.get("type") ?? "game";
    if (!query) return fail("VALIDATION_ERROR", "请输入搜索关键词", 422);

    const requested = typesRaw ? typesRaw.split(",") : [typeRaw];
    const types: MediaType[] = [];
    for (const value of requested) {
      const parsed = mediaTypeSchema.safeParse(value.trim());
      if (parsed.success && !types.includes(parsed.data)) types.push(parsed.data);
    }
    if (!types.length) return fail("VALIDATION_ERROR", "未知的内容类型", 422);

    const providersParam = url.searchParams.get("providers");
    const providers = providersParam
      ? (providersParam.split(",").filter(Boolean) as ProviderId[])
      : undefined;

    const { results, errors, statuses } = await searchAllTypes(types, query, { providers });

    const existing = await getExistingExternalKeys(results.flatMap((r) => r.sources));

    return ok({
      results: results.map((r) => ({
        ...r,
        inLibrary: r.sources.some((s) => existing.has(`${s.provider}:${s.externalId}`)),
      })),
      errors,
      statuses,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
