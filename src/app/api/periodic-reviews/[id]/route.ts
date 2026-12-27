import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { getPeriodicReviewById } from "@/lib/periodic-reviews";
import { isUuid, periodicReviewUpdateSchema } from "@/lib/validation";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "复盘记录不存在", 404);
    const review = await getPeriodicReviewById(id);
    if (!review) return fail("NOT_FOUND", "复盘记录不存在", 404);
    return ok(review);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "复盘记录不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = periodicReviewUpdateSchema.parse(raw);
    const db = await getDb();

    const [updated] = await db
      .update(schema.periodicReviews)
      .set({
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.highlights !== undefined ? { highlights: data.highlights } : {}),
        ...(data.challenges !== undefined ? { challenges: data.challenges } : {}),
        ...(data.nextFocus !== undefined ? { nextFocus: data.nextFocus } : {}),
        ...(data.summaryMd !== undefined ? { summaryMd: data.summaryMd } : {}),
        ...(data.rating !== undefined ? { rating: data.rating } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.periodicReviews.id, id))
      .returning();

    if (!updated) return fail("NOT_FOUND", "复盘记录不存在", 404);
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
    if (!isUuid(id)) return fail("NOT_FOUND", "复盘记录不存在", 404);
    const db = await getDb();
    const [deleted] = await db
      .delete(schema.periodicReviews)
      .where(eq(schema.periodicReviews.id, id))
      .returning({ id: schema.periodicReviews.id });
    if (!deleted) return fail("NOT_FOUND", "复盘记录不存在", 404);
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
