"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import type { MediaType } from "@/db/schema";

interface SeasonInfo {
  season: number;
  episodes: number;
  name?: string;
}
interface EpisodeInfo {
  season: number;
  episode: number;
  title?: string;
}
interface WatchedInfo {
  season: number;
  episode: number;
  logId: string;
}

export function EpisodeTracker({
  entryId,
  type,
  progressTotal,
  seasons,
  episodes,
  watched,
}: {
  entryId: string;
  type: MediaType;
  progressTotal?: number | null;
  seasons?: SeasonInfo[];
  episodes?: EpisodeInfo[];
  watched: WatchedInfo[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [localWatched, setLocalWatched] = useState<WatchedInfo[]>(watched);

  const seasonList = useMemo<SeasonInfo[]>(() => {
    if (seasons?.length) return seasons;
    const count = progressTotal ?? episodes?.length ?? 0;
    return count ? [{ season: 1, episodes: count }] : [];
  }, [seasons, progressTotal, episodes]);

  const watchedMap = useMemo(() => {
    const map = new Map<string, WatchedInfo>();
    for (const item of localWatched) map.set(`${item.season}-${item.episode}`, item);
    return map;
  }, [localWatched]);

  const orderedEpisodes = useMemo(() => {
    const list: Array<{ season: number; episode: number }> = [];
    for (const season of seasonList) {
      for (let episode = 1; episode <= season.episodes; episode += 1) {
        list.push({ season: season.season, episode });
      }
    }
    return list;
  }, [seasonList]);

  const totalEpisodes = seasonList.reduce((sum, s) => sum + s.episodes, 0);
  const titleFor = (season: number, episode: number) =>
    episodes?.find((e) => e.season === season && e.episode === episode)?.title;

  async function toggle(season: number, episode: number) {
    const key = `${season}-${episode}`;
    const existing = watchedMap.get(key);
    setBusy(key);
    try {
      if (existing) {
        await apiFetch(`/api/logs/${existing.logId}`, { method: "DELETE" });
        setLocalWatched((list) => list.filter((w) => !(w.season === season && w.episode === episode)));
      } else {
        const index = orderedEpisodes.findIndex(
          (item) => item.season === season && item.episode === episode,
        );
        const target = orderedEpisodes
          .slice(0, index + 1)
          .filter((item) => !watchedMap.has(`${item.season}-${item.episode}`));

        if (target.length) {
          const response = await apiFetch<{
            logs: Array<{ id: string; meta: Record<string, unknown> | null; progressTo: number | null }>;
          }>(`/api/entries/${entryId}/logs`, {
            method: "POST",
            ...jsonBody({ kind: "episode_watch", episodes: target }),
          });

          const created = response.logs.map((log) => {
            const logMeta = (log.meta ?? {}) as { season?: number; episode?: number };
            return {
              season: logMeta.season ?? 1,
              episode: logMeta.episode ?? log.progressTo ?? 0,
              logId: log.id,
            };
          });
          setLocalWatched((list) => [...list, ...created]);
          if (target.length > 1) {
            toast.success(`已标记 ${target.length} 集为已看`);
          }
        }
      }
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "操作失败");
    } finally {
      setBusy(null);
    }
  }

  if (!seasonList.length) {
    return (
      <p className="rounded-xl border border-dashed border-line px-5 py-8 text-center text-sm text-muted">
        暂无集数信息。可以在「我的记录」中手动设置总集数，或刷新元数据。
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="font-mono text-xs tabular-nums text-muted">
          EPISODES · {localWatched.length}/{totalEpisodes}
        </p>
        <p className="text-xs text-muted">点击方格标记已看，自动补全之前的集数</p>
      </div>

      {seasonList.map((season) => {
        const seasonEpisodes = Array.from({ length: season.episodes }, (_, i) => i + 1);
        const seasonWatched = localWatched.filter((w) => w.season === season.season).length;
        return (
          <div key={season.season}>
            <div className="mb-2.5 flex items-baseline justify-between">
              <h4 className="text-sm font-medium">
                {season.name || `第 ${season.season} 季`}
                <span className="ml-2 font-mono text-xs tabular-nums text-muted">
                  {seasonWatched}/{season.episodes}
                </span>
              </h4>
              {seasonWatched === season.episodes ? (
                <span className="inline-flex items-center gap-1 text-xs text-[var(--section)]">
                  <Check className="size-3" /> 完结
                </span>
              ) : null}
            </div>
            <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-12 lg:grid-cols-16">
              {seasonEpisodes.map((episode) => {
                const key = `${season.season}-${episode}`;
                const isWatched = watchedMap.has(key);
                const title = titleFor(season.season, episode);
                return (
                  <button
                    key={key}
                    onClick={() => toggle(season.season, episode)}
                    disabled={busy === key}
                    title={title ? `第 ${episode} 集 · ${title}` : `第 ${episode} 集`}
                    className={cn(
                      "relative grid h-7 place-items-center rounded-md border font-mono text-xs tabular-nums transition-all",
                      isWatched
                        ? "border-transparent bg-[var(--section)] font-semibold text-[#0a0a0b]"
                        : "border-line text-muted hover:border-[var(--section)] hover:text-ink",
                      busy === key && "opacity-50",
                    )}
                  >
                    {busy === key ? <Loader2 className="size-3 animate-spin" /> : episode}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
