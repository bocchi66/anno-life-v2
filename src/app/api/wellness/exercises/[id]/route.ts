import { fail, handleRouteError, ok } from "@/lib/api";
import { isUuid } from "@/lib/validation";
import { deleteExercise } from "@/lib/wellness";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "动作不存在", 404);
    const deleted = await deleteExercise(id);
    if (!deleted) return fail("NOT_FOUND", "动作不存在", 404);
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
