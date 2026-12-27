import { fail, handleRouteError, ok } from "@/lib/api";
import { isValidMonthKey } from "@/features/calendar/types";
import { getLifeCalendarMonth } from "@/lib/life-calendar";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const monthParam = url.searchParams.get("month");
    if (monthParam && !isValidMonthKey(monthParam)) {
      return fail("VALIDATION_ERROR", "month 参数格式应为 YYYY-MM", 422);
    }
    const payload = await getLifeCalendarMonth(monthParam);
    return ok(payload);
  } catch (error) {
    return handleRouteError(error);
  }
}
