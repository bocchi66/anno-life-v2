import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { FocusServiceError } from "@/lib/focus";
import { getFocusImmersiveState } from "@/lib/focus-immersive-server";
import { rejectRevokedSession } from "@/lib/session";
import { saveFocusImmersivePrefs } from "@/lib/settings";
import { focusImmersivePrefsPatchSchema } from "@/lib/validation";

export async function GET(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const state = await getFocusImmersiveState();
    return ok(state);
  } catch (error) {
    if (error instanceof FocusServiceError) {
      return fail(error.code, error.message, error.status);
    }
    return handleRouteError(error);
  }
}

export async function PUT(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const raw = await readJson<unknown>(request);
    const parsed = focusImmersivePrefsPatchSchema.parse(raw);
    const saved = await saveFocusImmersivePrefs(parsed);
    return ok(saved);
  } catch (error) {
    return handleRouteError(error);
  }
}
