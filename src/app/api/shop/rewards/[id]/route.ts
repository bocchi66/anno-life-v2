import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { deleteShopReward, updateShopReward } from "@/lib/focus";
import { isUuid, shopRewardUpdateSchema } from "@/lib/validation";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "奖励商品不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = shopRewardUpdateSchema.parse(raw);
    const updated = await updateShopReward(id, data);
    if (!updated) return fail("NOT_FOUND", "奖励商品不存在", 404);
    return ok(updated);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "奖励商品不存在", 404);
    const deleted = await deleteShopReward(id);
    if (!deleted) return fail("NOT_FOUND", "奖励商品不存在", 404);
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
