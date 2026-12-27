import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { computeAssetMetrics } from "@/lib/assets";
import { toDateOnly } from "@/lib/utils";
import { assetUpdateSchema, isUuid } from "@/lib/validation";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "物品记录不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = assetUpdateSchema.parse(raw);
    const db = await getDb();

    const [existing] = await db
      .select()
      .from(schema.assets)
      .where(eq(schema.assets.id, id))
      .limit(1);
    if (!existing) return fail("NOT_FOUND", "物品记录不存在", 404);

    const effectivePurchaseDate = data.purchaseDate ?? toDateOnly(existing.purchaseDate);
    const effectiveRetiredDate =
      data.retiredDate !== undefined
        ? data.retiredDate
        : existing.retiredDate
          ? toDateOnly(existing.retiredDate)
          : null;

    if (effectiveRetiredDate && effectiveRetiredDate < effectivePurchaseDate) {
      return fail("VALIDATION_ERROR", "退役/出售日期不能早于购入日期", 400);
    }

    const [updated] = await db
      .update(schema.assets)
      .set({
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.kind !== undefined ? { kind: data.kind } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.brand !== undefined ? { brand: data.brand } : {}),
        ...(data.purchasePriceCents !== undefined
          ? { purchasePriceCents: data.purchasePriceCents }
          : {}),
        ...(data.resalePriceCents !== undefined
          ? { resalePriceCents: data.resalePriceCents }
          : {}),
        ...(data.purchaseDate !== undefined ? { purchaseDate: data.purchaseDate } : {}),
        ...(data.retiredDate !== undefined ? { retiredDate: data.retiredDate } : {}),
        ...(data.warrantyUntil !== undefined ? { warrantyUntil: data.warrantyUntil } : {}),
        ...(data.note !== undefined ? { note: data.note } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.assets.id, id))
      .returning();

    if (!updated) return fail("NOT_FOUND", "物品记录不存在", 404);
    return ok({ ...updated, ...computeAssetMetrics(updated) });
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
    if (!isUuid(id)) return fail("NOT_FOUND", "物品记录不存在", 404);
    const db = await getDb();
    const [deleted] = await db
      .delete(schema.assets)
      .where(eq(schema.assets.id, id))
      .returning({ id: schema.assets.id });
    if (!deleted) return fail("NOT_FOUND", "物品记录不存在", 404);
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
