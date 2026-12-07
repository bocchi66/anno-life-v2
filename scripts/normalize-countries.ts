/**
 * One-off maintenance: normalise `items.countries` so the country filter can
 * group values consistently.
 *
 * - TMDB used to store ISO-3166 codes (`US`), Bangumi stores Chinese names
 *   (`美国`). This maps every two-letter code through Intl.DisplayNames.
 * - Anime subjects on Bangumi have no country field, so the Bangumi provider
 *   now infers it from staff/broadcaster text; this script asks the provider
 *   for each anime item that still has no country and fills it in.
 *
 * Run with `pnpm exec tsx scripts/normalize-countries.ts` while the app is
 * stopped (PGlite locks its data directory).
 */
import { and, eq } from "drizzle-orm";
import { closeDb, getDb, schema } from "../src/db";
import { bangumiProvider } from "../src/providers/bangumi";
import type { MediaType } from "../src/db/schema";
import type { NormalizedItem } from "../src/providers/types";

const regionNames = (() => {
  try {
    return new Intl.DisplayNames(["zh-CN"], { type: "region" });
  } catch {
    return null;
  }
})();

function normalize(values: string[] | null | undefined): string[] {
  const result: string[] = [];
  for (const raw of values ?? []) {
    const value = raw.trim();
    if (!value) continue;
    const code = value.toUpperCase();
    const mapped =
      regionNames && /^[A-Z]{2}$/.test(code) ? regionNames.of(code) ?? value : value;
    if (!result.includes(mapped)) result.push(mapped);
  }
  return result;
}

function isAnime(type: MediaType) {
  return type === "anime_series" || type === "anime_movie";
}

async function main() {
  const db = await getDb();
  const items = await db.select().from(schema.items);
  let updated = 0;

  for (const item of items) {
    let countries = normalize(item.countries);

    if (isAnime(item.type) && countries.length === 0) {
      const external = await db
        .select()
        .from(schema.externalIds)
        .where(
          and(
            eq(schema.externalIds.itemId, item.id),
            eq(schema.externalIds.provider, "bangumi"),
          ),
        )
        .limit(1);

      if (external[0]) {
        try {
          const detail: NormalizedItem = await bangumiProvider.getDetail(
            external[0].externalId,
            item.type,
          );
          countries = normalize(detail.countries);
        } catch (error) {
          console.warn(`无法刷新 ${item.title}:`, (error as Error).message);
        }
      }
    }

    if (countries.length && JSON.stringify(countries) !== JSON.stringify(item.countries ?? [])) {
      await db.update(schema.items).set({ countries }).where(eq(schema.items.id, item.id));
      updated += 1;
      console.log(`${item.title}: ${(item.countries ?? []).join(",") || "—"} → ${countries.join(",")}`);
    }
  }

  console.log(`已更新 ${updated} 个条目的国家信息。`);
  await closeDb();
}

main().catch(async (error) => {
  console.error(error);
  await closeDb();
  process.exit(1);
});
