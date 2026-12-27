import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import {
  FocusServiceError,
  getFocusSummary,
  listFocusSessions,
  recordFocusSession,
} from "@/lib/focus";
import { focusSessionCreateSchema } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const limitRaw = Number(url.searchParams.get("limit") ?? "50");
    const limit = Number.isFinite(limitRaw)
      ? Math.max(1, Math.min(200, Math.floor(limitRaw)))
      : 50;

    const [sessions, summary] = await Promise.all([
      listFocusSessions(limit),
      getFocusSummary(),
    ]);
    return ok({ sessions, summary }, { total: sessions.length });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    const data = focusSessionCreateSchema.parse(raw);
    const result = await recordFocusSession(data);
    return ok(result, null, 201);
  } catch (error) {
    if (error instanceof FocusServiceError) {
      return fail(error.code, error.message, error.status);
    }
    return handleRouteError(error);
  }
}
