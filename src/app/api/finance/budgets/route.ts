import { handleRouteError, ok, readJson } from "@/lib/api";
import { listFinanceBudgets, upsertFinanceBudget } from "@/lib/finance";
import { todayISO } from "@/lib/utils";
import { financeBudgetUpsertSchema } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const monthParam = url.searchParams.get("month");
    const periodKey =
      monthParam && /^\d{4}-\d{2}$/.test(monthParam)
        ? monthParam
        : todayISO().slice(0, 7);
    const rows = await listFinanceBudgets(periodKey);
    return ok(rows);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    const data = financeBudgetUpsertSchema.parse(raw);
    const saved = await upsertFinanceBudget(data);
    return ok(saved);
  } catch (error) {
    return handleRouteError(error);
  }
}
