import { LibraryView } from "./library-view";
import { libraryFacets, listLibrary, type SortKey } from "@/lib/library";
import { SECTIONS, TYPE_META, type SectionKey } from "@/lib/media";
import type { EntryStatus, MediaType } from "@/db/schema";

const SORTS: SortKey[] = ["updated", "added", "finished", "rating", "time", "release", "title"];

export async function SectionPage({
  sectionKey,
  searchParams,
}: {
  sectionKey: SectionKey;
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const section = SECTIONS[sectionKey];
  const get = (key: string) => {
    const value = searchParams[key];
    return Array.isArray(value) ? value[0] : value;
  };

  const typeParam = get("type");
  const type = section.types.includes(typeParam as MediaType) ? (typeParam as MediaType) : undefined;
  const statusParam = get("status");
  const statuses = section.statuses.includes(statusParam as EntryStatus)
    ? ([statusParam as EntryStatus] as EntryStatus[])
    : undefined;
  const page = Math.max(1, Number(get("page")) || 1);
  const pageSize = 48;
  const sortParam = get("sort") as SortKey | undefined;
  const sort = sortParam && SORTS.includes(sortParam) ? sortParam : "updated";
  const year = Number(get("year")) || undefined;
  const country = get("country") || undefined;
  const genre = get("genre") || undefined;
  const ratingParam = get("rating");
  const parsedRating =
    ratingParam !== undefined && ratingParam !== "" && ratingParam !== "unrated"
      ? Number(ratingParam)
      : undefined;
  const rating = parsedRating !== undefined && Number.isFinite(parsedRating) ? parsedRating : undefined;
  const unrated = ratingParam === "unrated";
  const query = get("q") || undefined;

  const [library, facets] = await Promise.all([
    listLibrary({
      section: sectionKey,
      type,
      statuses,
      page,
      pageSize,
      sort,
      year,
      country,
      genre,
      rating,
      unrated,
      query,
    }),
    libraryFacets(sectionKey),
  ]);

  const typeOptions = section.types.map((value) => ({ value, label: TYPE_META[value].label }));

  return (
    <div data-section={sectionKey} className="fade-up">
      <LibraryView
        sectionKey={sectionKey}
        entries={library.entries}
        total={library.total}
        page={library.page}
        pageSize={library.pageSize}
        years={facets.years}
        countries={facets.countries}
        genres={facets.genres}
        ratings={facets.ratings}
        typeOptions={typeOptions}
      />
    </div>
  );
}
