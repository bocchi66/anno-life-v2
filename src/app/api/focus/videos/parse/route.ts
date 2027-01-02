import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { FocusServiceError } from "@/lib/focus";
import { parseAndSaveFocusVideo } from "@/lib/focus-immersive-server";
import { rejectRevokedSession } from "@/lib/session";
import { TikHubError } from "@/lib/tikhub";
import { focusVideoParseSchema } from "@/lib/validation";

export async function POST(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const raw = await readJson<unknown>(request);
    const { input } = focusVideoParseSchema.parse(raw);
    const result = await parseAndSaveFocusVideo(input);
    return ok(result, null, 201);
  } catch (error) {
    if (error instanceof TikHubError || error instanceof FocusServiceError) {
      return fail(error.code, error.message, error.status);
    }
    return handleRouteError(error);
  }
}
