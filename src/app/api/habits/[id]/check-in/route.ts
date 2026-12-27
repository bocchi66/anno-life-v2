import { z } from "zod";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { deleteHabitCheckIn, upsertHabitCheckIn } from "@/lib/habits";
import { habitLogUpsertSchema, isUuid } from "@/lib/validation";

const checkInBodySchema = habitLogUpsertSchema.extend({
  mode: z.enum(["set", "increment"]).optional().default("set"),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "习惯不存在", 404);
    const raw = await readJson<unknown>(request).catch(() => ({}));
    const data = checkInBodySchema.parse(raw);

    const result = await upsertHabitCheckIn(id, {
      logDate: data.logDate,
      count: data.count,
      note: data.note,
      mode: data.mode,
    });
    if (!result) return fail("NOT_FOUND", "习惯不存在", 404);
    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "习惯不存在", 404);
    const url = new URL(request.url);
    const dateParam = url.searchParams.get("date") || undefined;
    if (dateParam && !/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      return fail("VALIDATION_ERROR", "日期格式需为 YYYY-MM-DD", 422);
    }

    const result = await deleteHabitCheckIn(id, dateParam);
    if (!result) return fail("NOT_FOUND", "习惯不存在", 404);
    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}
