import { z } from "zod";
import { handleRouteError, ok, readJson } from "@/lib/api";
import { rejectRevokedSession } from "@/lib/session";
import { getTaskCategories, saveTaskCategories } from "@/lib/settings";
import { TASK_CATEGORY_COLOR_KEYS } from "@/lib/task-categories";

const categoriesUpdateSchema = z.object({
  categories: z
    .array(
      z.object({
        name: z.string().trim().min(1, "类型名称不能为空").max(24, "类型名称最多 24 个字"),
        color: z.enum(TASK_CATEGORY_COLOR_KEYS),
      }),
    )
    .max(40, "最多支持 40 个自定义待办类型"),
});

export async function GET(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const categories = await getTaskCategories();
    return ok(categories);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PUT(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const body = await readJson<unknown>(request);
    const parsed = categoriesUpdateSchema.parse(body);
    const saved = await saveTaskCategories(parsed.categories);
    return ok(saved);
  } catch (error) {
    return handleRouteError(error);
  }
}
