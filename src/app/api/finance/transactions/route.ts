import { getDb, schema } from "@/db";
import type { FinanceTxType } from "@/db/schema";
import { handleRouteError, ok, readJson } from "@/lib/api";
import { listFinanceTransactions } from "@/lib/finance";
import { financeTxCreateSchema, financeTxTypeSchema } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const month = url.searchParams.get("month") || undefined;
    const startDate = url.searchParams.get("startDate") || undefined;
    const endDate = url.searchParams.get("endDate") || undefined;
    const txTypeRaw = url.searchParams.get("txType");
    const txType = financeTxTypeSchema.safeParse(txTypeRaw).success
      ? (txTypeRaw as FinanceTxType)
      : undefined;
    const category = url.searchParams.get("category") || undefined;
    const accountName = url.searchParams.get("accountName") || undefined;
    const q = url.searchParams.get("q") || undefined;

    const rows = await listFinanceTransactions({
      month,
      startDate,
      endDate,
      txType,
      category,
      accountName,
      q,
    });
    return ok(rows, { total: rows.length });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    const data = financeTxCreateSchema.parse(raw);
    const db = await getDb();

    const occurredAt = data.occurredAt
      ? new Date(data.occurredAt)
      : new Date(`${data.occurredOn}T12:00:00+08:00`);

    const [created] = await db
      .insert(schema.financeTransactions)
      .values({
        txType: data.txType,
        amountCents: data.amountCents,
        currency: data.currency,
        category: data.category,
        accountName: data.accountName,
        counterparty: data.counterparty ?? null,
        note: data.note ?? null,
        occurredOn: data.occurredOn,
        occurredAt,
        source: data.source,
      })
      .returning();

    return ok(created, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
