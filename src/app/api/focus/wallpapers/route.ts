import { fail, handleRouteError, ok } from "@/lib/api";
import { FocusServiceError } from "@/lib/focus";
import { uploadFocusWallpaper } from "@/lib/focus-immersive-server";
import { rejectRevokedSession } from "@/lib/session";
import { MAX_UPLOAD_BYTES } from "@/lib/uploads";

export async function POST(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return fail("VALIDATION_ERROR", "缺少上传文件字段 file", 400);
    }
    if (file.size === 0) {
      return fail("VALIDATION_ERROR", "上传文件为空", 400);
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return fail("PAYLOAD_TOO_LARGE", "壁纸大小不能超过 10MB", 413);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const wallpaper = await uploadFocusWallpaper({
      buffer,
      filename: file.name,
    });

    return ok(wallpaper, null, 201);
  } catch (error) {
    if (error instanceof FocusServiceError) {
      return fail(error.code, error.message, error.status);
    }
    const message = error instanceof Error ? error.message : "上传失败";
    if (/仅支持|超过|为空|非法|越界/.test(message)) {
      return fail("VALIDATION_ERROR", message, 400);
    }
    return handleRouteError(error);
  }
}
