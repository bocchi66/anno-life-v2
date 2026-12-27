import { z } from "zod";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { normalizeTagName } from "@/lib/memo-tags";
import { deleteMemoTag, renameMemoTag } from "@/lib/memos";

const renameSchema = z.object({
  oldTag: z.string().min(1),
  newTag: z.string().min(1),
});

const deleteSchema = z.object({
  tag: z.string().min(1),
});

export async function PATCH(request: Request) {
  try {
    const body = await readJson(request);
    const parsed = renameSchema.safeParse(body);
    if (!parsed.success) {
      return fail("VALIDATION_ERROR", "请填写有效的旧标签与新标签名称", 422);
    }
    const oldTag = normalizeTagName(parsed.data.oldTag);
    const newTag = normalizeTagName(parsed.data.newTag);
    if (!oldTag || !newTag) {
      return fail("VALIDATION_ERROR", "标签名不能包含空格或 # 符号", 422);
    }
    const result = await renameMemoTag(oldTag, newTag);
    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const url = new URL(request.url);
    const queryTag = url.searchParams.get("tag");
    let rawTag = queryTag ?? "";

    if (!rawTag) {
      const body = await readJson(request).catch(() => null);
      const parsed = deleteSchema.safeParse(body);
      if (parsed.success) rawTag = parsed.data.tag;
    }

    const tag = normalizeTagName(rawTag);
    if (!tag) {
      return fail("VALIDATION_ERROR", "请指定要移除的标签名称", 422);
    }
    const result = await deleteMemoTag(tag);
    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}
