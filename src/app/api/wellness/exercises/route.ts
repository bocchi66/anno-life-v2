import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { exerciseCreateSchema } from "@/lib/validation";
import { createExercise, listExercises, seedDefaultExercises } from "@/lib/wellness";

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: string; cause?: { code?: string } }).code ??
    (error as { cause?: { code?: string } }).cause?.code;
  return code === "23505";
}

export async function GET() {
  try {
    const exercises = await listExercises();
    return ok(exercises, { total: exercises.length });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    if (
      raw &&
      typeof raw === "object" &&
      "seedPresets" in raw &&
      (raw as { seedPresets?: unknown }).seedPresets === true
    ) {
      const result = await seedDefaultExercises();
      const exercises = await listExercises();
      return ok({ ...result, exercises }, null, 200);
    }

    const data = exerciseCreateSchema.parse(raw);
    const created = await createExercise(data);
    return ok(created, null, 201);
  } catch (error) {
    if (isUniqueViolation(error)) {
      return fail("CONFLICT", "同名动作已存在", 409);
    }
    return handleRouteError(error);
  }
}
