import { handleRouteError, ok } from "@/lib/api";
import { getHabitOverviewStats } from "@/lib/habits";

export async function GET() {
  try {
    const stats = await getHabitOverviewStats();
    return ok(stats);
  } catch (error) {
    return handleRouteError(error);
  }
}
