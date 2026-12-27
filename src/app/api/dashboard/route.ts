import { handleRouteError, ok } from "@/lib/api";
import { getDashboardSnapshot } from "@/lib/dashboard";

export async function GET() {
  try {
    const snapshot = await getDashboardSnapshot();
    return ok(snapshot);
  } catch (error) {
    return handleRouteError(error);
  }
}
