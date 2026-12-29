import { handleRouteError, ok, readJson } from "@/lib/api";
import { rejectRevokedSession } from "@/lib/session";
import { getFocusCoinConfig, saveFocusCoinConfig } from "@/lib/settings";
import { focusCoinConfigPatchSchema } from "@/lib/validation";

export async function GET(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const config = await getFocusCoinConfig();
    return ok(config);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PUT(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const raw = await readJson<unknown>(request);
    const parsed = focusCoinConfigPatchSchema.parse(raw);
    const saved = await saveFocusCoinConfig(parsed);
    return ok(saved);
  } catch (error) {
    return handleRouteError(error);
  }
}
