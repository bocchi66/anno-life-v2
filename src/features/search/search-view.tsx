"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CornerDownLeft,
  Link2,
  Loader2,
  Plus,
  Search as SearchIcon,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Cover } from "@/components/media/cover";
import { Rating } from "@/components/media/rating";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { SECTIONS, TYPE_META, type SectionKey } from "@/lib/media";
import { cn } from "@/lib/utils";
import { IsbnScanner } from "./isbn-scanner";
import type { MediaType, ProviderId } from "@/db/schema";

const SECTION_TABS: Array<{ key: SectionKey; type: MediaType }> = [
  { key: "games", type: "game" },
  { key: "movies", type: "movie" },
  { key: "anime", type: "anime_series" },
  { key: "books", type: "book" },
];

const PROVIDER_LABEL: Record<string, string> = {
  steam: "Steam",
  igdb: "IGDB",
  tmdb: "TMDB",
  bangumi: "Bangumi",
  anilist: "AniList",
  openlibrary: "OpenLibrary",
  googlebooks: "Google Books",
  imdb: "IMDb",
  manual: "手动",
};

interface SearchResultItem {
  provider: ProviderId;
  externalId: string;
  type: MediaType;
  sourceType?: "movie" | "tv";
  title: string;
  originalTitle?: string;
  year?: number;
  coverUrl?: string;
  summary?: string;
  externalRating?: Record<string, number | string>;
  sources: Array<{ provider: ProviderId; externalId: string }>;
  inLibrary: boolean;
}

interface SearchPayload {
  results: SearchResultItem[];
  errors: Array<{ provider: ProviderId; label: string; message: string }>;
  statuses: Array<{ provider: ProviderId; label: string; configured: boolean }>;
}

interface LookupCandidate {
  provider: ProviderId;
  externalId: string;
  type: MediaType;
  sourceType?: "movie" | "tv";
  title?: string;
  coverUrl?: string;
  year?: number;
}

type IsbnResult = Omit<SearchResultItem, "sources" | "inLibrary">;

function looksLikeReference(value: string) {
  return (
    /^https?:\/\//i.test(value.trim()) ||
    /^\d{9,13}[\dXx]$/.test(value.trim()) ||
    /^97[89][\d-]{10,17}$/.test(value.trim())
  );
}

export function SearchView({
  initialType,
  initialQuery,
}: {
  initialType: MediaType;
  initialQuery: string;
}) {
  const router = useRouter();
  const initialSection = (Object.keys(SECTIONS) as SectionKey[]).find((key) =>
    SECTIONS[key].types.includes(initialType),
  );
  const [sectionKey, setSectionKey] = useState<SectionKey>(initialSection ?? "games");
  const [animeProviders, setAnimeProviders] = useState<ProviderId[]>(["tmdb"]);
  const [query, setQuery] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [payload, setPayload] = useState<SearchPayload | null>(null);
  const [candidates, setCandidates] = useState<LookupCandidate[] | null>(null);
  const [isbnResults, setIsbnResults] = useState<IsbnResult[]>([]);
  const [searched, setSearched] = useState(false);

  const runSearch = useCallback(
    async (value: string, mediaTypes: MediaType[], providers?: ProviderId[]) => {
      const trimmed = value.trim();
      if (!trimmed) return;
      setLoading(true);
      setSearched(true);
      setIsbnResults([]);
      setCandidates(null);
      try {
        const providerQuery = providers?.length ? `&providers=${providers.join(",")}` : "";
        const data = await apiFetch<SearchPayload>(
          `/api/search?q=${encodeURIComponent(trimmed)}&types=${mediaTypes.join(",")}${providerQuery}`,
        );
        setPayload(data);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "搜索失败");
        setPayload({ results: [], errors: [], statuses: [] });
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const lookupIsbn = useCallback(async (isbn: string) => {
    setLoading(true);
    setSearched(true);
    setCandidates(null);
    setPayload(null);
    setIsbnResults([]);
    try {
      const data = await apiFetch<{ isbn: string; results: IsbnResult[] }>(
        `/api/lookup/isbn/${encodeURIComponent(isbn)}`,
      );
      setIsbnResults(data.results);
      toast.success(`ISBN ${data.isbn}：找到 ${data.results.length} 个结果`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ISBN 查询失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const sectionTypes = SECTIONS[initialSection ?? "games"].types;
    if (initialQuery) {
      void runSearch(
        initialQuery,
        sectionTypes,
        initialSection === "anime" ? ["tmdb"] : undefined,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleAnimeProvider(provider: ProviderId) {
    const next = animeProviders.includes(provider)
      ? animeProviders.filter((item) => item !== provider)
      : [...animeProviders, provider];
    if (!next.length) return;
    setAnimeProviders(next);
    if (sectionKey === "anime" && query.trim()) {
      void runSearch(query, SECTIONS.anime.types, next);
    }
  }

  function switchSection(key: SectionKey) {
    if (key === sectionKey) return;
    setSectionKey(key);
    setQuery("");
    setPayload(null);
    setCandidates(null);
    setIsbnResults([]);
    setSearched(false);
    router.replace(`/archive/search?type=${SECTIONS[key].types[0]}`, { scroll: false });
  }

  async function submit(event?: React.FormEvent) {
    event?.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    if (looksLikeReference(trimmed)) {
      setLoading(true);
      setSearched(true);
      setIsbnResults([]);
      try {
        const data = await apiFetch<{ candidates: LookupCandidate[] }>(
          `/api/lookup?url=${encodeURIComponent(trimmed)}`,
        );
        setCandidates(data.candidates);
        setPayload(null);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "无法识别该链接");
        setCandidates(null);
      } finally {
        setLoading(false);
      }
      return;
    }

    router.replace(`/archive/search?type=${SECTIONS[sectionKey].types[0]}&q=${encodeURIComponent(trimmed)}`, {
      scroll: false,
    });
    await runSearch(
      trimmed,
      SECTIONS[sectionKey].types,
      sectionKey === "anime" ? animeProviders : undefined,
    );
  }

  async function add(item: {
    provider: ProviderId;
    externalId: string;
    type: MediaType;
    sourceType?: "movie" | "tv";
  }) {
    const key = `${item.provider}:${item.externalId}`;
    setAdding(key);
    try {
      const entry = await apiFetch<{ itemId: string; id: string }>("/api/entries", {
        method: "POST",
        ...jsonBody({
          provider: item.provider,
          externalId: item.externalId,
          type: item.type,
          sourceType: item.sourceType,
        }),
      });
      toast.success("已加入你的库");
      const section = Object.values(SECTIONS).find((s) => s.types.includes(item.type));
      router.push(`/archive/${section?.key ?? "games"}/${entry.itemId}`);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加失败");
    } finally {
      setAdding(null);
    }
  }

  const section = SECTIONS[sectionKey];

  return (
    <div className="fade-up mx-auto max-w-5xl space-y-8">
      <header>
        <p className="eyebrow">DISCOVER · ADD</p>
        <h1 className="display mt-1.5 text-3xl leading-[1.1] sm:text-[2.5rem]">找一部作品</h1>
        <p className="mt-2 text-[15px] text-muted">
          从外部数据源搜索元数据，一键收进你的档案。也可以直接粘贴 Steam / TMDB / Bangumi 链接或 ISBN。
        </p>
      </header>

      <div className="space-y-4">
        <div className="flex flex-wrap gap-1 border-b border-line pb-3">
          {SECTION_TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => switchSection(tab.key)}
              data-section={tab.key}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm transition-colors",
                sectionKey === tab.key
                  ? "bg-[color-mix(in_srgb,var(--section)_14%,transparent)] font-medium text-[var(--section)]"
                  : "text-muted hover:bg-surface-2 hover:text-ink",
              )}
            >
              {SECTIONS[tab.key].label}
            </button>
          ))}
          {sectionKey === "movies" || sectionKey === "anime" ? (
            <span className="ml-auto hidden items-center font-mono text-xs text-muted/75 sm:flex">
              {sectionKey === "movies" ? "电影 · 剧集 · 纪录片 合并搜索" : "剧集 · 剧场版 合并搜索"}
            </span>
          ) : null}
        </div>

        <form onSubmit={submit} className="flex gap-2">
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={
                sectionKey === "games"
                  ? "搜索游戏名，或粘贴 Steam 链接…"
                  : sectionKey === "books"
                    ? "搜索书名 / 漫画名 / 作者，或粘贴 ISBN…"
                    : "搜索标题，或粘贴 TMDB / Bangumi 链接…"
              }
              className="h-12 w-full rounded-xl border border-line bg-surface pl-11 pr-24 text-[15px] outline-none transition-colors placeholder:text-muted/50 focus:border-[var(--section)]/60"
              autoFocus
            />
            <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
              {sectionKey === "books" ? <IsbnScanner onDetected={lookupIsbn} /> : null}
              <span className="hidden items-center gap-0.5 rounded border border-line px-1.5 py-0.5 font-mono text-[11px] text-muted/70 sm:inline-flex">
                <CornerDownLeft className="size-2.5" /> Enter
              </span>
              <Button type="submit" size="sm" variant="accent" disabled={loading || !query.trim()}>
                {loading ? <Loader2 className="size-3.5 animate-spin" /> : "搜索"}
              </Button>
            </div>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <div className="flex flex-wrap items-center gap-2">
            <Link2 className="size-3" />
            {sectionKey === "games" ? (
              <>
                <span>数据源</span>
                <Badge variant="outline">Steam</Badge>
                <Badge variant="outline">IGDB</Badge>
              </>
            ) : sectionKey === "books" ? (
              <>
                <span>数据源</span>
                <Badge variant="outline">Bangumi</Badge>
                <Badge variant="outline">Google Books</Badge>
                <Badge variant="outline">Open Library</Badge>
              </>
            ) : sectionKey === "anime" ? (
              <>
                <span>数据源</span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line px-2 py-1 transition-colors hover:border-line-strong">
                  <input
                    type="checkbox"
                    checked={animeProviders.includes("tmdb")}
                    onChange={() => toggleAnimeProvider("tmdb")}
                    disabled={animeProviders.length === 1 && animeProviders.includes("tmdb")}
                    className="size-3 accent-[var(--section)]"
                  />
                  TMDB
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line px-2 py-1 transition-colors hover:border-line-strong">
                  <input
                    type="checkbox"
                    checked={animeProviders.includes("bangumi")}
                    onChange={() => toggleAnimeProvider("bangumi")}
                    disabled={animeProviders.length === 1 && animeProviders.includes("bangumi")}
                    className="size-3 accent-[var(--section)]"
                  />
                  Bangumi
                </label>
              </>
            ) : (
              <>
                <span>数据源</span>
                <Badge variant="outline">TMDB</Badge>
              </>
            )}
          </div>
          <ManualCreate sectionKey={sectionKey} onCreated={(id) => router.push(`/archive/${sectionKey}/${id}`)} />
        </div>
      </div>

      {sectionKey === "movies" &&
      payload?.statuses?.some((status) => !status.configured && status.provider === "tmdb") ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-400/25 bg-amber-400/5 px-4 py-3 text-xs text-amber-200/90">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <p>
            尚未配置 TMDB Read Access Token，影视搜索不可用。
            <Link href="/settings" className="ml-1 underline underline-offset-2">
              前往设置
            </Link>
          </p>
        </div>
      ) : null}

      {!searched && !loading ? (
        <div className="rounded-2xl border border-dashed border-line px-6 py-14 text-center">
          <SearchIcon className="mx-auto size-6 text-muted/40" />
          <p className="display mt-4 text-2xl">输入关键词，开始建立档案</p>
          <p className="mt-1.5 text-sm text-muted">
            元数据来自公共数据库；选中结果后会同时创建作品与我的记录。
          </p>
          <div className="mx-auto mt-8 grid max-w-2xl grid-cols-1 gap-6 text-left sm:grid-cols-3">
            {[
              ["01", "搜索", "名称、Steam / TMDB / Bangumi 链接或 ISBN"],
              ["02", "确认来源", "跨源结果自动去重，可挑最完整的一条"],
              ["03", "加入库", "状态、评分与进度随时修改"],
            ].map(([step, title, description]) => (
              <div key={step} className="border-t border-line pt-3">
                <p className="font-mono text-xs text-muted/75">{step}</p>
                <p className="mt-1 text-sm font-medium">{title}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">{description}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {isbnResults.length ? (
        <section>
          <p className="eyebrow">ISBN LOOKUP</p>
          <h2 className="display mt-1 text-2xl">ISBN 查询结果</h2>
          <div className="mt-4 space-y-2">
            {isbnResults.map((result) => (
              <article
                key={`${result.provider}:${result.externalId}`}
                className="flex gap-4 rounded-xl border border-line bg-surface/40 p-3 transition-colors hover:border-line-strong"
              >
                <Cover
                  src={result.coverUrl}
                  title={result.title}
                  type="book"
                  className="h-[104px] w-[72px] shrink-0 rounded-md"
                  sizes="72px"
                />
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="text-[11px]">
                      {PROVIDER_LABEL[result.provider]}
                    </Badge>
                    {result.year ? (
                      <span className="font-mono text-xs tabular-nums text-muted">{result.year}</span>
                    ) : null}
                  </div>
                  <h3 className="mt-1 truncate text-[15px] font-medium">{result.title}</h3>
                  {result.summary ? (
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted/85">
                      {result.summary}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-end">
                  <Button
                    size="sm"
                    variant="accent"
                    onClick={() =>
                      add({ provider: result.provider, externalId: result.externalId, type: result.type })
                    }
                    disabled={adding === `${result.provider}:${result.externalId}`}
                  >
                    {adding === `${result.provider}:${result.externalId}` ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Plus className="size-3.5" />
                    )}
                    加入库
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {candidates?.length ? (
        <section>
          <p className="eyebrow">RECOGNIZED</p>
          <h2 className="display mt-1 text-2xl">从链接识别到 {candidates.length} 个作品</h2>
          <div className="mt-4 space-y-2">
            {candidates.map((candidate) => (
              <div
                key={`${candidate.provider}:${candidate.externalId}`}
                className="flex items-center gap-3 rounded-xl border border-line bg-surface/50 p-3"
              >
                <Cover
                  src={candidate.coverUrl}
                  title={candidate.title ?? "识别结果"}
                  type={candidate.type}
                  className="h-16 w-11 shrink-0 rounded-md"
                  sizes="44px"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{candidate.title ?? `${candidate.provider} #${candidate.externalId}`}</p>
                  <p className="font-mono text-xs text-muted">
                    {PROVIDER_LABEL[candidate.provider]} · {TYPE_META[candidate.type].label}
                  </p>
                </div>
                <Button size="sm" onClick={() => add(candidate)} disabled={adding === `${candidate.provider}:${candidate.externalId}`}>
                  添加
                </Button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {loading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((index) => (
            <div key={index} className="h-24 animate-pulse rounded-xl border border-line bg-surface/40" />
          ))}
        </div>
      ) : payload && payload.results.length ? (
        <section>
          <div className="flex items-end justify-between">
            <div>
              <p className="eyebrow">RESULTS</p>
              <h2 className="display mt-1 text-2xl">
                {payload.results.length} 个结果
                <span className="ml-2 font-sans text-xs font-normal text-muted">按匹配度排序</span>
              </h2>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            {payload.results.map((result) => {
              const key = `${result.provider}:${result.externalId}`;
              const ratingEntry = Object.entries(result.externalRating ?? {})[0];
              return (
                <article
                  key={key}
                  className="group flex gap-4 rounded-xl border border-line bg-surface/40 p-3 transition-colors hover:border-line-strong"
                >
                  <Cover
                    src={result.coverUrl}
                    title={result.title}
                    type={result.type}
                    className={
                      result.type === "game"
                        ? "h-[68px] w-[120px] shrink-0 rounded-md"
                        : "h-[104px] w-[72px] shrink-0 rounded-md"
                    }
                    sizes={result.type === "game" ? "120px" : "72px"}
                  />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {result.sources.map((source) => (
                        <Badge key={`${source.provider}:${source.externalId}`} variant="outline" className="text-[11px]">
                          {PROVIDER_LABEL[source.provider]}
                        </Badge>
                      ))}
                      <Badge variant="muted" className="text-[11px]">
                        {TYPE_META[result.type].label}
                      </Badge>
                      {result.year ? (
                        <span className="font-mono text-xs tabular-nums text-muted">{result.year}</span>
                      ) : null}
                    </div>
                    <h3 className="mt-1 truncate text-[15px] font-medium">{result.title}</h3>
                    {result.originalTitle ? (
                      <p className="truncate text-xs italic text-muted">{result.originalTitle}</p>
                    ) : null}
                    {result.summary ? (
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted/85">{result.summary}</p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-col items-end justify-between gap-2">
                    {ratingEntry ? (
                      <span className="font-mono text-xs text-muted">
                        {ratingEntry[0]}{" "}
                        {typeof ratingEntry[1] === "number"
                          ? Number.isInteger(ratingEntry[1])
                            ? ratingEntry[1]
                            : ratingEntry[1].toFixed(1)
                          : ratingEntry[1]}
                      </span>
                    ) : (
                      <span />
                    )}
                    {result.inLibrary ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-xs text-emerald-300">
                        <Check className="size-3" /> 已收录
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        variant="accent"
                        onClick={() =>
                          add({
                            provider: result.provider,
                            externalId: result.externalId,
                            type: result.type,
                            sourceType: result.sourceType,
                          })
                        }
                        disabled={adding === key}
                      >
                        {adding === key ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
                        加入库
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : searched && !loading && !candidates?.length ? (
        <div className="rounded-2xl border border-dashed border-line px-6 py-14 text-center">
          <Sparkles className="mx-auto size-6 text-muted/40" />
          <p className="display mt-3 text-xl">没有找到结果</p>
          <p className="mt-1 text-sm text-muted">
            换个关键词，或使用「手动创建」直接录入。也可以先到设置页检查数据源是否配置。
          </p>
        </div>
      ) : null}

      {payload?.errors?.length ? (
        <div className="space-y-1 text-[11px] text-muted">
          {payload.errors.map((error) => (
            <p key={error.provider}>
              <span className="text-amber-300/80">{error.label}</span>：{error.message}（已跳过，不影响其他结果）
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ManualCreate({
  sectionKey,
  onCreated,
}: {
  sectionKey: SectionKey;
  onCreated: (itemId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [originalTitle, setOriginalTitle] = useState("");
  const [year, setYear] = useState("");
  const [type, setType] = useState<MediaType>(SECTIONS[sectionKey].types[0]);
  const [summary, setSummary] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    try {
      const result = await apiFetch<{ item: { id: string } }>("/api/items", {
        method: "POST",
        ...jsonBody({
          type,
          title,
          originalTitle: originalTitle || undefined,
          year: year || undefined,
          summary: summary || undefined,
          coverUrl: coverUrl || undefined,
        }),
      });
      toast.success("已创建条目");
      setOpen(false);
      setTitle("");
      onCreated(result.item.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "创建失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex justify-end">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button size="sm" variant="ghost" className="text-xs text-muted">
            查不到？手动创建 <ArrowRight className="size-3" />
          </Button>
        </DialogTrigger>
        <DialogContent title="手动创建条目" description="用于数据源查不到的作品，之后仍可关联外部源。">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>类型</Label>
              <Select
                value={type}
                onChange={(value) => setType(value as MediaType)}
                aria-label="类型"
                options={SECTIONS[sectionKey].types.map((option) => ({
                  value: option,
                  label: TYPE_META[option].label,
                }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>年份</Label>
              <Input type="number" value={year} onChange={(event) => setYear(event.target.value)} placeholder="2026" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>标题</Label>
            <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="作品名称" />
          </div>
          <div className="space-y-1.5">
            <Label>原名 / 副标题</Label>
            <Input value={originalTitle} onChange={(event) => setOriginalTitle(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>封面 URL（可选）</Label>
            <Input value={coverUrl} onChange={(event) => setCoverUrl(event.target.value)} placeholder="https://…" />
          </div>
          <div className="space-y-1.5">
            <Label>简介（可选）</Label>
            <Textarea value={summary} onChange={(event) => setSummary(event.target.value)} className="min-h-20" />
          </div>
          <div className="flex justify-end">
            <Button onClick={create} disabled={busy || !title.trim()}>
              {busy ? "创建中…" : "创建条目"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
