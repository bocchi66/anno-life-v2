import { handleRouteError, ok } from "@/lib/api";
import { yearReport } from "@/lib/stats";

export async function GET(request: Request) {
  try {
    const year = Number(new URL(request.url).searchParams.get("year")) || new Date().getFullYear();
    return ok(await yearReport(year));
  } catch (error) {
    return handleRouteError(error);
  }
}
