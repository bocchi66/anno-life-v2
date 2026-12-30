import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import {
  DocFolderError,
  deleteDocumentFolder,
  updateDocumentFolder,
} from "@/lib/doc-folders-server";
import {
  documentFolderDeleteSchema,
  documentFolderUpdateSchema,
  isUuid,
} from "@/lib/validation";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "文件夹不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = documentFolderUpdateSchema.parse(raw);

    const updated = await updateDocumentFolder(id, {
      name: data.name,
      parentId: data.parentId,
      sortOrder: data.sortOrder,
    });
    return ok(updated);
  } catch (error) {
    if (error instanceof DocFolderError) {
      return fail(error.code, error.message, error.status);
    }
    return handleRouteError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "文件夹不存在", 404);

    const url = new URL(request.url);
    const queryMode = url.searchParams.get("mode");
    let rawInput: unknown = {};
    if (queryMode !== null) {
      rawInput = { mode: queryMode };
    } else {
      const text = await request.text().catch(() => "");
      if (text.trim()) {
        try {
          rawInput = JSON.parse(text) as unknown;
        } catch {
          return fail("VALIDATION_ERROR", "请求体不是合法的 JSON", 400);
        }
      }
    }

    const { mode } = documentFolderDeleteSchema.parse(rawInput);
    const result = await deleteDocumentFolder(id, mode);
    return ok(result);
  } catch (error) {
    if (error instanceof DocFolderError) {
      return fail(error.code, error.message, error.status);
    }
    return handleRouteError(error);
  }
}
