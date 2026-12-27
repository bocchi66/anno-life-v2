import type { ReviewPeriodType } from "@/db/schema";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { createOrGetPeriodicReview, listPeriodicReviews } from "@/lib/periodic-reviews";
import { periodicReviewCreateSchema, reviewPeriodTypeSchema } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const periodTypeParam = url.searchParams.get("periodType");
    const periodType = reviewPeriodTypeSchema.safeParse(periodTypeParam).success
      ? (periodTypeParam as ReviewPeriodType)
      : undefined;

    const rows = await listPeriodicReviews(periodType);
    return ok(rows, { total: rows.length });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    const data = periodicReviewCreateSchema.parse(raw);
    const result = await createOrGetPeriodicReview(data);
    return ok(result.review, { created: result.created }, result.created ? 201 : 200);
  } catch (error) {
    if (error instanceof Error && /格式不合法|超出该年有效/.test(error.message)) {
      return fail("VALIDATION_ERROR", error.message, 422);
    }
    return handleRouteError(error);
  }
}
