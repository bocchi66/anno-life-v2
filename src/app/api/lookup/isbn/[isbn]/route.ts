import { fail, handleRouteError, ok } from "@/lib/api";
import { SECTIONS } from "@/lib/media";
import { lookupIsbnOl } from "@/providers/openlibrary";
import { googleBooksProvider } from "@/providers/googlebooks";
import type { SearchResult } from "@/providers/types";

type Ctx = { params: Promise<{ isbn: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  try {
    const { isbn: raw } = await ctx.params;
    const isbn = decodeURIComponent(raw).replace(/[^0-9Xx]/g, "");
    if (isbn.length !== 10 && isbn.length !== 13) {
      return fail("VALIDATION_ERROR", "ISBN 应为 10 位或 13 位", 422);
    }

    const results: SearchResult[] = [];
    const [ol, gb] = await Promise.all([
      lookupIsbnOl(isbn).catch(() => null),
      (googleBooksProvider.searchAll?.(`isbn:${isbn}`, SECTIONS.books.types, { limit: 3 }) ?? Promise.resolve([])).catch(
      () => [],
    ),
    ]);

    if (ol) {
      results.push({
        provider: "openlibrary",
        externalId: ol.externalId,
        type: ol.type,
        title: ol.title,
        year: ol.year,
        coverUrl: ol.coverUrl,
        summary: ol.summary,
        url: ol.url,
      });
    }
    results.push(...gb);

    if (!results.length) {
      return fail("NOT_FOUND", "没有找到该 ISBN，请手动创建条目", 404);
    }

    return ok({ isbn, results });
  } catch (error) {
    return handleRouteError(error);
  }
}
