import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { financeTxUpdateSchema, isUuid } from "@/lib/validation";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "账单记录不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = financeTxUpdateSchema.parse(raw);
    const db = await getDb();

    const [updated] = await db
      .update(schema.financeTransactions)
      .set({
        ...(data.txType !== undefined ? { txType: data.txType } : {}),
        ...(data.amountCents !== undefined ? { amountCents: data.amountCents } : {}),
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.accountName !== undefined ? { accountName: data.accountName } : {}),
        ...(data.counterparty !== undefined ? { counterparty: data.counterparty } : {}),
        ...(data.note !== undefined ? { note: data.note } : {}),
        ...(data.occurredOn !== undefined ? { occurredOn: data.occurredOn } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.financeTransactions.id, id))
      .returning();

    if (!updated) return fail("NOT_FOUND", "账单记录不存在", 404);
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
    if (!isUuid(id)) return fail("NOT_FOUND", "账单记录不存在", 404);
    const db = await getDb();
    const [deleted] = await db
      .delete(schema.financeTransactions)
      .where(eq(schema.financeTransactions.id, id))
      .returning({ id: schema.financeTransactions.id });
    if (!deleted) return fail("NOT_FOUND", "账单记录不存在", 404);
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
