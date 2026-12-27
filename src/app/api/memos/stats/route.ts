import { handleRouteError, ok } from "@/lib/api";
import { getMemoStats } from "@/lib/memos";

export async function GET() {
  try {
    const stats = await getMemoStats();
    return ok(stats);
  } catch (error) {
    return handleRouteError(error);
  }
}
