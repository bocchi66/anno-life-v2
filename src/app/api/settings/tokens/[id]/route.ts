import { fail, handleRouteError, ok } from "@/lib/api";
import { revokeApiToken } from "@/lib/api-tokens";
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
      return fail("VALIDATION_ERROR", "Token ID 格式不合法", 400);
    }
    const revoked = await revokeApiToken(id);
    if (!revoked) {
      return fail("NOT_FOUND", "API Token 不存在", 404);
    }
    return ok(revoked);
  } catch (error) {
    return handleRouteError(error);
  }
}
