import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { linkExternalId, refreshItemMetadata } from "@/lib/items";
import { providerSchema } from "@/lib/validation";
import { getProvider } from "@/providers";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const body = (await readJson<{ provider?: string; externalId?: string }>(request)) ?? {};
    const provider = providerSchema.safeParse(body.provider);
    if (!provider.success || !body.externalId) {
      return fail("VALIDATION_ERROR", "需要 provider 与 externalId", 422);
    }
    if (!getProvider(provider.data)) return fail("PROVIDER_UNKNOWN", "该数据源不支持关联", 400);

    await linkExternalId(id, provider.data, body.externalId.trim());
    const bundle = await refreshItemMetadata(id).catch(() => null);
    return ok(bundle ?? { linked: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
