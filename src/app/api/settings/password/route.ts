import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { updateAdminPassword, verifyAdminPassword } from "@/lib/password";
import { startSession } from "@/lib/session";
import { passwordChangeSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    const parsed = passwordChangeSchema.safeParse(await readJson(request));
    if (!parsed.success) return fail("VALIDATION_ERROR", "新密码至少 6 位", 422);

    const valid = await verifyAdminPassword(parsed.data.currentPassword);
    if (!valid) return fail("INVALID_PASSWORD", "当前密码不正确", 401);

    await updateAdminPassword(parsed.data.newPassword);
    const secure =
      new URL(request.url).protocol === "https:" ||
      request.headers.get("x-forwarded-proto") === "https";
    await startSession(secure);
    return ok({ updated: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
