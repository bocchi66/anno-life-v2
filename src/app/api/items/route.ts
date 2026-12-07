import { createItemFromMetadata } from "@/lib/items";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import { manualItemSchema } from "@/lib/validation";
import type { NormalizedItem } from "@/providers/types";

export async function POST(request: Request) {
  try {
    const parsed = manualItemSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return fail("VALIDATION_ERROR", parsed.error.issues.map((i) => i.message).join("；"), 422);
    }
    const data = parsed.data;

    const year = data.year ? Number(data.year) : data.releaseDate ? new Date(data.releaseDate).getFullYear() : undefined;

    const meta: NormalizedItem = {
      provider: "manual",
      externalId: crypto.randomUUID(),
      type: data.type,
      title: data.title,
      originalTitle: data.originalTitle || undefined,
      summary: data.summary || undefined,
      coverUrl: data.coverUrl || undefined,
      releaseDate: data.releaseDate || undefined,
      year: Number.isFinite(year) ? year : undefined,
      genres: data.genres ?? [],
      countries: data.countries ?? [],
      details: data.details,
    };

    const { item, entry } = await createItemFromMetadata(meta, {
      status: data.status,
      entry: {
        rating: data.rating != null && data.rating !== "" ? String(data.rating) : null,
      },
    });

    return ok({ item, entry }, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
