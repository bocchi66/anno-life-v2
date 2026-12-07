import { handleRouteError, ok } from "@/lib/api";
import { monthlyActivity, monthlyCompletions } from "@/lib/stats";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const year = Number(url.searchParams.get("year")) || new Date().getFullYear();
    const metric = url.searchParams.get("metric") ?? "completions";
    const data = metric === "activity" ? await monthlyActivity(year) : await monthlyCompletions(year);
    return ok({ year, metric, data });
  } catch (error) {
    return handleRouteError(error);
  }
}
