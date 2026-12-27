import { fail, handleRouteError, ok } from "@/lib/api";
import { refreshReviewMetrics } from "@/lib/periodic-reviews";
import { isUuid } from "@/lib/validation";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "复盘记录不存在", 404);
    const updated = await refreshReviewMetrics(id);
    if (!updated) return fail("NOT_FOUND", "复盘记录不存在", 404);
    return ok(updated);
  } catch (error) {
    return handleRouteError(error);
  }
}
