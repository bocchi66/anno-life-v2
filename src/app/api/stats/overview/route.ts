import { handleRouteError, ok } from "@/lib/api";
import { overviewStats, statusCounts } from "@/lib/stats";

export async function GET(request: Request) {
  try {
    const year = Number(new URL(request.url).searchParams.get("year")) || new Date().getFullYear();
    const [overview, counts] = await Promise.all([overviewStats(year), statusCounts()]);
    return ok({ overview, counts });
  } catch (error) {
    return handleRouteError(error);
  }
}
