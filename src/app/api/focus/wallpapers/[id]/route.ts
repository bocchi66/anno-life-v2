import { fail, handleRouteError, ok } from "@/lib/api";
import { FocusServiceError } from "@/lib/focus";
import { deleteFocusWallpaper } from "@/lib/focus-immersive-server";
import { rejectRevokedSession } from "@/lib/session";
import { isUuid } from "@/lib/validation";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const { id } = await context.params;
    if (!isUuid(id)) {
      return fail("NOT_FOUND", "壁纸不存在", 404);
    }
    const result = await deleteFocusWallpaper(id);
    return ok(result);
  } catch (error) {
    if (error instanceof FocusServiceError) {
      return fail(error.code, error.message, error.status);
    }
    return handleRouteError(error);
  }
}
