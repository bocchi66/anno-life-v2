import { fail, handleRouteError, ok } from "@/lib/api";
import { refreshItemMetadata } from "@/lib/items";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const bundle = await refreshItemMetadata(id);
    if (!bundle) return fail("NOT_FOUND", "条目不存在", 404);
    return ok(bundle);
  } catch (error) {
    return handleRouteError(error);
  }
}
