import { handleRouteError, ok, readJson } from "@/lib/api";
import { createShopReward, listShopRewards } from "@/lib/focus";
import { shopRewardCreateSchema } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("includeArchived") === "1";
    const rewards = await listShopRewards(includeArchived);
    return ok(rewards, { total: rewards.length });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    const data = shopRewardCreateSchema.parse(raw);
    const created = await createShopReward(data);
    return ok(created, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
