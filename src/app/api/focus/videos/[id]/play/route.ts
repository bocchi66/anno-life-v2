import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { FocusServiceError } from "@/lib/focus";
import { resolvePlayableFocusVideo } from "@/lib/focus-immersive-server";
import { rejectRevokedSession } from "@/lib/session";
import { TikHubError } from "@/lib/tikhub";
import { isUuid } from "@/lib/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const { id } = await context.params;
    if (!isUuid(id)) {
      return fail("NOT_FOUND", "视频记录不存在", 404);
    }
    const body = await readJson<{ forceRefresh?: boolean; quality?: string }>(request).catch(
      () => ({ forceRefresh: false, quality: undefined }),
    );
    const result = await resolvePlayableFocusVideo(id, {
      forceRefresh: Boolean(body?.forceRefresh),
      quality: typeof body?.quality === "string" && body.quality.trim() ? body.quality.trim() : undefined,
    });
    return ok(result);
  } catch (error) {
    if (error instanceof TikHubError || error instanceof FocusServiceError) {
      return fail(error.code, error.message, error.status);
    }
    return handleRouteError(error);
  }
}
