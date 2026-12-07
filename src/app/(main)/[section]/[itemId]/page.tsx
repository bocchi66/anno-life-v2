import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  ExternalLink,
  Globe2,
  Hash,
  Layers,
  Star,
  Users,
} from "lucide-react";
import { Cover } from "@/components/media/cover";
import { imageSrc } from "@/lib/images";
import { Rating } from "@/components/media/rating";
import { Badge } from "@/components/ui/badge";
import { EntryPanel } from "@/features/entry/entry-panel";
import { EntryActions } from "@/features/entry/entry-actions";
import { EpisodeTracker } from "@/features/entry/episode-tracker";
import { LogTimeline } from "@/features/entry/log-timeline";
import { ReviewSection } from "@/features/entry/review-section";
import { ReadingTimer } from "@/features/entry/reading-timer";
import { getItemBundle } from "@/lib/items";
import { getEntryBundleByItem } from "@/lib/library";
import { entryLogs } from "@/lib/activity";
import { getDb, schema } from "@/db";
import { desc, eq, sql } from "drizzle-orm";
import { SECTIONS, TYPE_META, isBookType, sectionOf, type SectionKey } from "@/lib/media";
import { formatDate, formatMinutes, toDateOnly } from "@/lib/utils";
import type { MediaType, ProviderId } from "@/db/schema";

export const dynamic = "force-dynamic";

interface Meta {
  seasons?: Array<{ season: number; episodes: number; name?: string; airDate?: string }>;
  episodes?: Array<{ season: number; episode: number; title?: string; airDate?: string }>;
  screenshots?: string[];
  homepage?: string;
  steamUrl?: string;
  tmdbUrl?: string;
  bgmUrl?: string;
  anilistUrl?: string;
  igdbUrl?: string;
  tagline?: string;
  imdbId?: string;
  isbn?: string;
}

const PROVIDER_LABEL: Record<string, string> = {
  steam: "Steam",
  tmdb: "TMDB",
  bangumi: "Bangumi",
  anilist: "AniList",
  openlibrary: "Open Library",
  googlebooks: "Google Books",
  igdb: "IGDB",
  imdb: "IMDb",
  manual: "手动创建",
};

function providerHref(provider: ProviderId, externalId: string, meta: Meta): string | undefined {
  switch (provider) {
    case "steam":
      return meta.steamUrl ?? `https://store.steampowered.com/app/${externalId}`;
    case "tmdb":
      return meta.tmdbUrl;
    case "bangumi":
      return meta.bgmUrl ?? `https://bgm.tv/subject/${externalId}`;
    case "anilist":
      return meta.anilistUrl ?? `https://anilist.co/anime/${externalId}`;
    case "openlibrary":
      return `https://openlibrary.org/works/${externalId}`;
    case "googlebooks":
      return `https://books.google.com/books?id=${externalId}`;
    case "igdb":
      return meta.igdbUrl;
    case "imdb":
      return `https://www.imdb.com/title/${externalId}`;
    default:
      return undefined;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ section: string; itemId: string }>;
}): Promise<Metadata> {
  const { itemId } = await params;
  const bundle = await getItemBundle(itemId).catch(() => null);
  return { title: bundle?.item.title ?? "详情" };
}

export default async function DetailPage({
  params,
}: {
  params: Promise<{ section: string; itemId: string }>;
}) {
  const { section, itemId } = await params;
  const sectionKey = section as SectionKey;
  if (!(sectionKey in SECTIONS)) notFound();

  const bundle = await getItemBundle(itemId);
  if (!bundle) notFound();
  if (sectionOf(bundle.item.type).key !== sectionKey) notFound();

  const entryBundle = await getEntryBundleByItem(itemId);
  const entry = entryBundle?.entry ?? null;
  const db = await getDb();
  const reviews = entry
    ? await db
        .select()
        .from(schema.reviews)
        .where(eq(schema.reviews.entryId, entry.id))
        .orderBy(desc(schema.reviews.createdAt))
    : [];
  const logs = entry ? await entryLogs(entry.id, 200) : [];

  const { item, gameDetail, videoDetail, bookDetail, people, externalIds } = bundle;
  const [releaseRow] = await db
    .select({ releaseDate: sql<string | null>`${schema.items.releaseDate}::text` })
    .from(schema.items)
    .where(eq(schema.items.id, itemId))
    .limit(1);
  const releaseDateForPanel =
    toDateOnly(releaseRow?.releaseDate) || toDateOnly(item.releaseDate);
  const meta = (item.metadata ?? {}) as Meta;
  const sectionConfig = sectionOf(item.type);
  const isVideo = item.type === "tv" || item.type === "movie" || item.type === "documentary" || item.type === "anime_series" || item.type === "anime_movie";
  const isBook = isBookType(item.type);
  const isGame = item.type === "game";
  const isMovieSection = sectionKey === "movies";
  const isAnimeSection = sectionKey === "anime";
  const isBookSection = sectionKey === "books";
  const rating = item.externalRating ?? {};

  const watched = logs
    .filter((log) => log.kind === "episode_watch")
    .map((log) => {
      const logMeta = (log.meta ?? {}) as { season?: number; episode?: number };
      return {
        season: logMeta.season ?? 1,
        episode: logMeta.episode ?? log.progressTo ?? 0,
        logId: log.id,
      };
    });

  const details: Array<{ label: string; values: string[] }> = [];
  if (gameDetail) {
    if (gameDetail.platforms?.length) details.push({ label: "平台", values: gameDetail.platforms });
    if (gameDetail.developers?.length) details.push({ label: "开发", values: gameDetail.developers });
    if (gameDetail.publishers?.length) details.push({ label: "发行", values: gameDetail.publishers });
    if (gameDetail.achievementsTotal)
      details.push({
        label: "成就",
        values: [`${gameDetail.achievementsUnlocked ?? 0} / ${gameDetail.achievementsTotal}`],
      });
  }
  if (videoDetail) {
    if (videoDetail.runtimeMin) details.push({ label: "单集时长", values: [formatMinutes(videoDetail.runtimeMin)] });
    if (videoDetail.seasonsCount) details.push({ label: "季数", values: [`${videoDetail.seasonsCount} 季`] });
    if (videoDetail.episodesCount) details.push({ label: "集数", values: [`${videoDetail.episodesCount} 集`] });
    if (videoDetail.status) details.push({ label: "状态", values: [videoDetail.status] });
    if (videoDetail.studio?.length) details.push({ label: "制作", values: videoDetail.studio });
    if (videoDetail.network?.length) details.push({ label: "播出", values: videoDetail.network });
  }
  if (bookDetail) {
    if (bookDetail.isbn13 || bookDetail.isbn10)
      details.push({ label: "ISBN", values: [bookDetail.isbn13 ?? bookDetail.isbn10 ?? ""] });
    if (bookDetail.publisher) details.push({ label: "出版", values: [bookDetail.publisher] });
    if (bookDetail.pageCount) details.push({ label: "页数", values: [`${bookDetail.pageCount} 页`] });
    if (bookDetail.format) details.push({ label: "版本", values: [bookDetail.format] });
    if (bookDetail.series) details.push({ label: "丛书", values: [bookDetail.series] });
  }
  if (item.countries?.length) details.push({ label: "地区", values: item.countries });
  if (item.languages?.length) details.push({ label: "语言", values: item.languages });

  const links = externalIds
    .map((ext) => ({
      label: PROVIDER_LABEL[ext.provider] ?? ext.provider,
      href: providerHref(ext.provider, ext.externalId, meta),
    }))
    .filter((link): link is { label: string; href: string } => Boolean(link.href));
  if (meta.homepage) links.push({ label: "官方网站", href: meta.homepage });

  const peopleByRole = new Map<string, typeof people>();
  const ROLE_LABEL: Record<string, string> = {
    cast: "主演 / 声优",
    director: "导演",
    author: "作者",
    writer: "编剧",
    studio: "制作",
    publisher: "发行",
    composer: "音乐",
    producer: "制片",
    designer: "角色设计",
    staff: "制作人员",
  };
  for (const person of people) {
    const role = ROLE_LABEL[person.role] ?? person.role;
    const list = peopleByRole.get(role) ?? [];
    if (!list.some((existing) => existing.name === person.name)) list.push(person);
    peopleByRole.set(role, list);
  }

  const movieSynopsis =
    isMovieSection && item.summary ? (
      <section className="rounded-2xl border border-line bg-surface/40 p-5 sm:p-6">
        <p className="eyebrow">SYNOPSIS</p>
        <p className="mt-3 whitespace-pre-line text-[14px] leading-[1.9] text-ink-soft">
          {item.summary}
        </p>
      </section>
    ) : null;

  const otherSynopsis =
    item.summary && (isAnimeSection || isBookSection) ? (
      <section>
        <p className="eyebrow">SYNOPSIS</p>
        <p className="mt-3 whitespace-pre-line text-[14.5px] leading-[1.9] text-ink-soft">{item.summary}</p>
      </section>
    ) : null;

  const stackedSynopsis = isMovieSection ? movieSynopsis : otherSynopsis;

  const progressBlock =
    isVideo && entry ? (
      <section className="rounded-2xl border border-line bg-surface/40 p-5">
        <div className="mb-4">
          <p className="eyebrow">PROGRESS</p>
          <h2 className="display mt-1 text-2xl">集数进度</h2>
        </div>
        <EpisodeTracker
          entryId={entry.id}
          type={item.type}
          progressTotal={entry.progressTotal ?? videoDetail?.episodesCount}
          seasons={meta.seasons}
          episodes={meta.episodes}
          watched={watched}
        />
      </section>
    ) : null;

  const recordBlock = entry ? (
    <EntryPanel
      entry={entry}
      type={item.type}
      releaseDate={releaseDateForPanel}
      progressTotal={
        entry.progressTotal ??
        videoDetail?.episodesCount ??
        bookDetail?.pageCount ??
        gameDetail?.achievementsTotal ??
        null
      }
    />
  ) : null;

  const reviewBlock = entry ? (
    <ReviewSection entryId={entry.id} reviews={reviews} rating={entry.rating} />
  ) : null;

  const readingBlock = isBook ? (
    <section className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
      <div>
        <p className="eyebrow">READING</p>
        <h2 className="display mt-1 text-2xl">阅读进度</h2>
        <p className="mt-2 text-sm text-muted">
          {entry?.progress ?? 0} 页
          {bookDetail?.pageCount ? ` / ${bookDetail.pageCount} 页` : ""}
          {entry?.totalTimeMin ? ` · 累计 ${formatMinutes(entry.totalTimeMin)}` : ""}
        </p>
      </div>
      {entry ? <ReadingTimer entryId={entry.id} progress={entry.progress} /> : null}
    </section>
  ) : null;

  const logBlock =
    entry && !isGame ? (
      <section className="rounded-2xl border border-line bg-surface/40 p-5">
        <LogTimeline entryId={entry.id} logs={logs} type={item.type} />
      </section>
    ) : null;

  const metaBlock = (
    <section className="rounded-2xl border border-line bg-surface/40 p-5">
      <p className="eyebrow">META</p>
      <MetaBlock id={item.id} aliases={item.aliases} updatedAt={item.metadataUpdatedAt ?? item.updatedAt} />
    </section>
  );

  return (
    <div data-section={sectionKey} className="fade-up space-y-8">
      <div className="flex items-center justify-between">
        <Link
          href={sectionConfig.href}
          className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-3.5" /> {sectionConfig.label}
        </Link>
        {entry ? (
          <div className="flex items-center gap-1.5">
            <EntryActions entryId={entry.id} itemId={item.id} section={sectionKey} title={item.title} />
          </div>
        ) : null}
      </div>

      <header className="relative overflow-hidden rounded-3xl border border-line bg-surface/40">
        {item.backdropUrl ? (
          <div className="absolute inset-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageSrc(item.backdropUrl)}
              alt=""
              className="h-full w-full scale-105 object-cover opacity-30 blur-[1px]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-bg via-bg/85 to-bg/40" />
          </div>
        ) : (
          <div
            className="absolute inset-0 opacity-[0.18]"
            style={{
              background:
                "radial-gradient(80% 80% at 15% 0%, var(--section) 0%, transparent 60%)",
            }}
          />
        )}

        <div className="relative grid gap-7 p-5 sm:p-8 lg:grid-cols-[210px_1fr] lg:gap-10 lg:p-10">
          <Cover
            sources={[
              isGame && (meta as { steamAppid?: number }).steamAppid
                ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${(meta as { steamAppid?: number }).steamAppid}/library_600x900.jpg`
                : null,
              item.coverUrl,
            ]}
            title={item.title}
            type={item.type}
            eager
            className="mx-auto aspect-[2/3] w-full max-w-[210px] rounded-xl shadow-2xl shadow-black/40 lg:mx-0"
            sizes="210px"
          />

          <div className="flex min-w-0 flex-col justify-start">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="section">{TYPE_META[item.type].label}</Badge>
              {item.year ? <span className="font-mono text-xs tabular-nums text-muted">{item.year}</span> : null}
              {meta.tagline ? <span className="text-xs text-muted/80">“{meta.tagline}”</span> : null}
            </div>

            <h1 className="display mt-2 text-3xl leading-[1.08] sm:text-4xl lg:text-[2.75rem]">{item.title}</h1>
            {item.originalTitle && item.originalTitle !== item.title ? (
              <p className="mt-2 font-serif text-base italic text-muted sm:text-lg">{item.originalTitle}</p>
            ) : null}

            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-muted">
              {item.releaseDate ? (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="size-3.5" /> {formatDate(item.releaseDate)}
                </span>
              ) : null}
              {videoDetail?.runtimeMin || (isVideo && meta.seasons?.length) ? (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="size-3.5" />
                  {videoDetail?.runtimeMin
                    ? formatMinutes(videoDetail.runtimeMin)
                    : `${meta.seasons?.length} 季`}
                </span>
              ) : null}
              {isGame && gameDetail?.platforms?.length ? (
                <span className="inline-flex items-center gap-1.5">
                  <Layers className="size-3.5" /> {gameDetail.platforms.join(" · ")}
                </span>
              ) : null}
              {item.countries?.length ? (
                <span className="inline-flex items-center gap-1.5">
                  <Globe2 className="size-3.5" /> {item.countries.slice(0, 2).join(" / ")}
                </span>
              ) : null}
              {entry?.rating ? (
                <span className="inline-flex items-center gap-1.5 text-accent">
                  <Star className="size-3.5" fill="currentColor" /> {Number(entry.rating).toFixed(1)}
                </span>
              ) : null}
            </div>

            {item.genres?.length ? (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {item.genres.slice(0, 8).map((genre) => (
                  <span
                    key={genre}
                    className="rounded-full border border-line px-2.5 py-0.5 text-xs text-muted"
                  >
                    {genre}
                  </span>
                ))}
              </div>
            ) : null}

            {Object.keys(rating).length ? (
              <div className="mt-5 flex flex-wrap gap-5">
                {Object.entries(rating).map(([source, value]) => (
                  <div key={source}>
                    <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted/75">{source}</p>
                    <p className="display text-xl tabular-nums">
                      {typeof value === "number"
                        ? Number.isInteger(value)
                          ? value
                          : value.toFixed(1)
                        : value}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}

            {item.summary && isGame ? (
              <div className="mt-6 border-t border-line pt-5">
                <p className="eyebrow">SYNOPSIS</p>
                <p className="mt-2.5 max-w-3xl whitespace-pre-line text-[13.5px] leading-[1.85] text-ink-soft">
                  {item.summary}
                </p>
              </div>
            ) : null}

            <div className="mt-6 grid gap-x-8 gap-y-6 border-t border-line pt-5 sm:grid-cols-3">
              <div>
                <p className="eyebrow">DETAILS</p>
                <DetailsBlock details={details} />
              </div>
              <div>
                <p className="eyebrow flex items-center gap-1.5">
                  <Users className="size-3" /> CREDITS
                </p>
                <CreditsBlock peopleByRole={peopleByRole} />
              </div>
              <div>
                <p className="eyebrow">LINKS</p>
                {links.length ? (
                  <LinksBlock links={links} />
                ) : (
                  <p className="mt-2 text-xs text-muted">暂无链接</p>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      {isMovieSection || isAnimeSection ? (
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-12">
          <div className="min-w-0 max-lg:contents lg:space-y-10">
            {stackedSynopsis ? <div className="max-lg:order-1">{stackedSynopsis}</div> : null}
            {progressBlock ? <div className="max-lg:order-2">{progressBlock}</div> : null}
            {reviewBlock ? <div className="max-lg:order-4">{reviewBlock}</div> : null}
          </div>

          <aside className="max-lg:contents lg:space-y-5">
            {recordBlock ? <div className="max-lg:order-3">{recordBlock}</div> : null}
            {logBlock ? <div className="max-lg:order-5">{logBlock}</div> : null}
            <div className="max-lg:order-6">{metaBlock}</div>
          </aside>
        </div>
      ) : isBookSection ? (
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-12">
          <div className="min-w-0 max-lg:contents lg:space-y-10">
            {otherSynopsis ? <div className="max-lg:order-1">{otherSynopsis}</div> : null}
            {readingBlock ? <div className="max-lg:order-3">{readingBlock}</div> : null}
            {reviewBlock ? <div className="max-lg:order-4">{reviewBlock}</div> : null}
          </div>

          <aside className="max-lg:contents lg:space-y-5">
            {recordBlock ? <div className="max-lg:order-2">{recordBlock}</div> : null}
            {logBlock ? <div className="max-lg:order-5">{logBlock}</div> : null}
            <div className="max-lg:order-6">{metaBlock}</div>
          </aside>
        </div>
      ) : (
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-12">
          <div className="min-w-0 space-y-10">
            {otherSynopsis}
            {progressBlock}
            {reviewBlock}
          </div>

          <aside className="space-y-5 max-lg:contents lg:order-none">
            {recordBlock ? <div className="max-lg:order-first">{recordBlock}</div> : null}
            {logBlock ? <div>{logBlock}</div> : null}
            <div className="max-lg:order-last">{metaBlock}</div>
          </aside>
        </div>
      )}
    </div>
  );
}

function DetailsBlock({ details }: { details: Array<{ label: string; values: string[] }> }) {
  if (!details.length) return <p className="mt-2 text-xs text-muted">暂无信息</p>;
  return (
    <dl className="mt-3 space-y-2.5">
      {details.map((row) => (
        <div key={row.label} className="grid grid-cols-[64px_1fr] gap-2 text-[12px]">
          <dt className="text-muted">{row.label}</dt>
          <dd className="text-ink-soft">{row.values.join(" / ")}</dd>
        </div>
      ))}
    </dl>
  );
}

function CreditsBlock({ peopleByRole }: { peopleByRole: Map<string, Array<{ name: string }>> }) {
  if (!peopleByRole.size) return <p className="mt-2 text-xs text-muted">暂无信息</p>;
  return (
    <div className="mt-3 space-y-2.5">
      {[...peopleByRole.entries()].slice(0, 5).map(([role, list]) => (
        <div key={role} className="grid grid-cols-[64px_1fr] gap-2 text-[12px]">
          <dt className="text-muted">{role}</dt>
          <dd className="text-ink-soft">
            {[...new Set(list.map((person) => person.name))].slice(0, 6).join(" / ")}
          </dd>
        </div>
      ))}
    </div>
  );
}

function LinksBlock({ links }: { links: Array<{ label: string; href: string }> }) {
  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {links.map((link) => (
        <a
          key={`${link.label}-${link.href}`}
          href={link.href}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs text-muted transition-colors hover:border-line-strong hover:text-ink"
        >
          {link.label}
          <ExternalLink className="size-2.5" />
        </a>
      ))}
    </div>
  );
}

function MetaBlock({
  id,
  aliases,
  updatedAt,
}: {
  id: string;
  aliases: string[];
  updatedAt: Date | string;
}) {
  return (
    <div className="mt-3 space-y-1.5 text-xs text-muted">
      <p className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1">
          <Hash className="size-3" /> 条目 ID
        </span>
        <span className="truncate font-mono text-[11px] text-muted/75">{id.slice(0, 8)}</span>
      </p>
      <p className="flex items-center justify-between gap-2">
        <span>更新时间</span>
        <span className="font-mono text-[11px]">{formatDate(updatedAt)}</span>
      </p>
      {aliases?.length ? (
        <p className="pt-1 leading-relaxed text-muted/80">别名：{aliases.join(" / ")}</p>
      ) : null}
    </div>
  );
}
