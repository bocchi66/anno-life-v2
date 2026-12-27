import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { isUuid, workoutLogUpdateSchema } from "@/lib/validation";
import { deleteWorkoutLog, updateWorkoutLog } from "@/lib/wellness";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "训练日志不存在", 404);
    const raw = await readJson<unknown>(request);
    const data = workoutLogUpdateSchema.parse(raw);
    const updated = await updateWorkoutLog(id, data);
    if (!updated) return fail("NOT_FOUND", "训练日志不存在", 404);
    return ok(updated);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "训练日志不存在", 404);
    const deleted = await deleteWorkoutLog(id);
    if (!deleted) return fail("NOT_FOUND", "训练日志不存在", 404);
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
