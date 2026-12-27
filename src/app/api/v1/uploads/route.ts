import { fail, handleRouteError, ok } from "@/lib/api";
import { authenticateV1Request } from "@/lib/api-tokens";
import { MAX_UPLOAD_BYTES, saveUploadedBuffer } from "@/lib/uploads";
import { isUuid } from "@/lib/validation";

export async function POST(request: Request) {
  const auth = await authenticateV1Request(request, "memos:write");
  if (!auth.ok) return auth.response;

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
      return fail("PAYLOAD_TOO_LARGE", "文件大小超过 10MB 上限", 413);
    }

    const entityTypeRaw = form.get("entityType");
    const entityIdRaw = form.get("entityId");
    const entityType =
      typeof entityTypeRaw === "string" && entityTypeRaw.trim()
        ? entityTypeRaw.trim().slice(0, 40)
        : null;
    const entityId = typeof entityIdRaw === "string" && isUuid(entityIdRaw) ? entityIdRaw : null;

    const buffer = Buffer.from(await file.arrayBuffer());
    const attachment = await saveUploadedBuffer({
      buffer,
      filename: file.name,
      entityType,
      entityId,
    });

    return ok({ ...attachment, url: `/api/uploads/${attachment.id}` }, null, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "上传失败";
    if (/仅支持|超过|为空|非法|越界/.test(message)) {
      return fail("VALIDATION_ERROR", message, 400);
    }
    return handleRouteError(error);
  }
}
