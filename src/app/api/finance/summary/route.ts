import { handleRouteError, ok } from "@/lib/api";
import { getFinanceSummary } from "@/lib/finance";
import { todayISO } from "@/lib/utils";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const monthParam = url.searchParams.get("month");
    const periodKey =
      monthParam && /^\d{4}-\d{2}$/.test(monthParam)
        ? monthParam
        : todayISO().slice(0, 7);
    const summary = await getFinanceSummary(periodKey);
    return ok(summary);
  } catch (error) {
    return handleRouteError(error);
  }
}
