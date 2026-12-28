import { z } from "zod";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { addDocCategory, deleteDocCategory, renameDocCategory } from "@/lib/memos";
import { rejectRevokedSession } from "@/lib/session";
import { getDocCategories } from "@/lib/settings";

const addCategorySchema = z.object({
  name: z.string().trim().min(1, "分类名称不能为空").max(24, "分类名称最多 24 个字"),
});

const renameCategorySchema = z.object({
  oldName: z.string().trim().min(1, "原分类名称不能为空").max(24, "分类名称最多 24 个字"),
  newName: z.string().trim().min(1, "新分类名称不能为空").max(24, "分类名称最多 24 个字"),
});

const deleteCategorySchema = z.object({
  name: z.string().trim().min(1, "分类名称不能为空").max(24, "分类名称最多 24 个字"),
  fallback: z.string().trim().min(1).max(24).optional(),
});

export async function GET(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const categories = await getDocCategories();
    return ok(categories);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const body = await readJson<unknown>(request);
    const parsed = addCategorySchema.parse(body);
    const result = await addDocCategory(parsed.name);
    return ok(result, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const body = await readJson<unknown>(request);
    const parsed = renameCategorySchema.parse(body);
    const result = await renameDocCategory(parsed.oldName, parsed.newName);
    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const url = new URL(request.url);
    const queryName = url.searchParams.get("name");
    let rawBody: unknown = null;
    if (!queryName) {
      rawBody = await readJson<unknown>(request).catch(() => null);
    }
    const parsed = deleteCategorySchema.safeParse(
      queryName
        ? {
            name: queryName,
            fallback: url.searchParams.get("fallback") || undefined,
          }
        : rawBody,
    );
    if (!parsed.success) {
      return fail(
        "VALIDATION_ERROR",
        parsed.error.issues.map((i) => i.message).join("；") || "请提供有效的分类名称",
        422,
      );
    }
    const result = await deleteDocCategory(parsed.data.name, parsed.data.fallback);
    return ok(result);
  } catch (error) {
    if (error instanceof Error && error.message.includes("至少保留")) {
      return fail("VALIDATION_ERROR", error.message, 400);
    }
    return handleRouteError(error);
  }
}
