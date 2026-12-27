import { fail, handleRouteError, ok } from "@/lib/api";
import { FocusServiceError, redeemShopReward } from "@/lib/focus";
import { isUuid } from "@/lib/validation";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "奖励商品不存在", 404);
    const result = await redeemShopReward(id);
    return ok(result);
  } catch (error) {
    if (error instanceof FocusServiceError) {
      return fail(error.code, error.message, error.status);
    }
    return handleRouteError(error);
  }
}
