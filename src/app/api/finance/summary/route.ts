import { handleRouteError, ok } from "@/lib/api";
import { getFinanceSummaryByRange } from "@/lib/finance";
import { todayISO } from "@/lib/utils";

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const YM_RE = /^\d{4}-\d{2}$/;

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const all = url.searchParams.get("all") === "1";
    const startDate = url.searchParams.get("startDate");
    const endDate = url.searchParams.get("endDate");
    const monthParam = url.searchParams.get("month");

    if (all) {
      const summary = await getFinanceSummaryByRange({ all: true });
      return ok(summary);
    }

    if (startDate && endDate && YMD_RE.test(startDate) && YMD_RE.test(endDate)) {
      const summary = await getFinanceSummaryByRange({ startDate, endDate });
      return ok(summary);
    }

    const periodKey =
      monthParam && YM_RE.test(monthParam) ? monthParam : todayISO().slice(0, 7);
    const summary = await getFinanceSummaryByRange({ month: periodKey });
    return ok(summary);
  } catch (error) {
    return handleRouteError(error);
  }
}
