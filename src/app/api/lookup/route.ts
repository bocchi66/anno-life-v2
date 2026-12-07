import type { MediaType, ProviderId } from "@/db/schema";
import { fail, handleRouteError, ok } from "@/lib/api";
import { bangumiSubjectType } from "@/providers/bangumi";
import { lookupIsbnOl } from "@/providers/openlibrary";
import { createItemFromMetadata } from "@/lib/items";

interface Candidate {
  provider: ProviderId;
  externalId: string;
  type: MediaType;
  title?: string;
  coverUrl?: string;
  year?: number;
}

function normalizeIsbn(value: string): string | null {
  const clean = value.replace(/[^0-9Xx]/g, "");
  if (clean.length === 13 && /^97[89]/.test(clean)) return clean;
  if (clean.length === 10) return clean.toUpperCase();
  return null;
}

export async function GET(request: Request) {
  try {
    const raw = new URL(request.url).searchParams.get("url")?.trim() ?? "";
    if (!raw) return fail("VALIDATION_ERROR", "请粘贴链接或 ISBN", 422);

    const candidates: Candidate[] = [];

    const steam = raw.match(/steampowered\.com\/app\/(\d+)/) || raw.match(/steam\/apps\/(\d+)/);
    if (steam) candidates.push({ provider: "steam", externalId: steam[1], type: "game" });

    const tmdb = raw.match(/themoviedb\.org\/(movie|tv)\/(\d+)/);
    if (tmdb) {
      candidates.push({
        provider: "tmdb",
        externalId: tmdb[2],
        type: tmdb[1] === "tv" ? "tv" : "movie",
      });
    }

    const bangumi = raw.match(/bgm\.tv\/subject\/(\d+)/) || raw.match(/bangumi\.tv\/subject\/(\d+)/);
    if (bangumi) {
      const type = await bangumiSubjectType(bangumi[1]).catch(() => "anime_series" as MediaType);
      candidates.push({ provider: "bangumi", externalId: bangumi[1], type });
    }

    const openLibrary = raw.match(/openlibrary\.org\/works\/(OL\w+W)/);
    if (openLibrary) candidates.push({ provider: "openlibrary", externalId: openLibrary[1], type: "book" });

    const google = raw.match(/[?&]id=([A-Za-z0-9_-]{6,})/);
    if (google && /books\.google/.test(raw)) {
      candidates.push({ provider: "googlebooks", externalId: google[1], type: "book" });
    }

    const isbn = normalizeIsbn(raw);
    if (isbn) {
      const ol = await lookupIsbnOl(isbn).catch(() => null);
      if (ol) {
        candidates.push({
          provider: "openlibrary",
          externalId: ol.externalId,
          type: "book",
          title: ol.title,
          coverUrl: ol.coverUrl,
          year: ol.year,
        });
      }
    }

    if (!candidates.length) {
      return fail("NOT_RECOGNIZED", "无法识别该链接，请尝试搜索名称或输入 ISBN", 404);
    }

    return ok({ candidates, isbn });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      provider?: ProviderId;
      externalId?: string;
      type?: MediaType;
      sourceType?: "movie" | "tv";
    };
    if (!body.provider || !body.externalId) return fail("VALIDATION_ERROR", "缺少参数", 422);
    const { getProvider } = await import("@/providers");
    const provider = getProvider(body.provider);
    if (!provider) return fail("PROVIDER_UNKNOWN", "未知数据源", 400);
    const detail = await provider.getDetail(
      body.externalId,
      body.type ?? provider.supports[0],
      body.sourceType,
    );
    const { item, entry } = await createItemFromMetadata(detail);
    return ok({ item, entry }, null, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
