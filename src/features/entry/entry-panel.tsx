"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { RatingInput } from "@/components/media/rating";
import { StatusSelect } from "@/components/media/status";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { sectionOf } from "@/lib/media";
import { toDateOnly, todayISO } from "@/lib/utils";
import type { Entry, MediaType } from "@/db/schema";

export function EntryPanel({
  entry,
  type,
  progressTotal,
  releaseDate,
  compact,
}: {
  entry: Entry;
  type: MediaType;
  progressTotal?: number | null;
  releaseDate?: string | Date | null;
  compact?: boolean;
}) {
  const router = useRouter();
  const section = sectionOf(type);
  const isGame = type === "game";
  const hideTotalTime =
    type === "movie" ||
    type === "tv" ||
    type === "documentary" ||
    type === "anime_series" ||
    type === "anime_movie";
  const total = progressTotal ?? entry.progressTotal ?? null;

  const [rating, setRating] = useState<string | null>(entry.rating ?? null);
  const [progress, setProgress] = useState<string>(String(entry.progress ?? ""));
  const [totalInput, setTotalInput] = useState<string>(String(total ?? ""));
  const [timeInput, setTimeInput] = useState<string>(
    isGame
      ? entry.totalTimeMin
        ? (entry.totalTimeMin / 60).toFixed(1)
        : ""
      : String(entry.totalTimeMin ?? ""),
  );
  const [startedAt, setStartedAt] = useState(toDateOnly(entry.startedAt));
  const [finishedAt, setFinishedAt] = useState(toDateOnly(entry.finishedAt));
  const [unknownDate, setUnknownDate] = useState(false);
  const previousDates = useRef<{ startedAt: string; finishedAt: string } | null>(null);
  const hasReleaseDateProp = releaseDate !== undefined;
  const propReleaseDay = toDateOnly(releaseDate);
  const [resolvedReleaseDay, setResolvedReleaseDay] = useState("");
  const [releaseLoading, setReleaseLoading] = useState(false);
  const releaseDay = propReleaseDay || resolvedReleaseDay;

  useEffect(() => {
    if (hasReleaseDateProp) {
      setResolvedReleaseDay("");
      setReleaseLoading(false);
      return;
    }
    let cancelled = false;
    setReleaseLoading(true);
    fetch(`/api/entries/${entry.id}`)
      .then((response) => response.json())
      .then((payload) => {
        if (!cancelled) setResolvedReleaseDay(toDateOnly(payload?.data?.item?.releaseDate));
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setReleaseLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [entry.id, hasReleaseDateProp]);
  const [completion, setCompletion] = useState(entry.completion ?? "none");
  const [platform, setPlatform] = useState(entry.platform ?? "");
  const [note, setNote] = useState(entry.privateNote ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [favorite, setFavorite] = useState(entry.favorite);

  async function patch(payload: Record<string, unknown>, key: string) {
    setBusy(key);
    try {
      await apiFetch(`/api/entries/${entry.id}`, { method: "PATCH", ...jsonBody(payload) });
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={compact ? "space-y-5" : "space-y-6 rounded-2xl border border-line bg-surface/50 p-5"}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="eyebrow">MY RECORD</p>
          <h2 className="display mt-1 text-xl">我的记录</h2>
        </div>
        <div className="flex items-center gap-2">
          <StatusSelect entryId={entry.id} type={type} status={entry.status} />
          <button
            onClick={() => {
              const next = !favorite;
              setFavorite(next);
              void patch({ favorite: next }, "favorite");
            }}
            className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
              favorite ? "border-rose-400/40 bg-rose-400/10 text-rose-300" : "border-line text-muted hover:text-ink"
            }`}
          >
            {favorite ? "已收藏" : "收藏"}
          </button>
        </div>
      </div>

      <div>
        <Label>评分</Label>
        <div className="mt-1.5">
          <RatingInput
            value={rating}
            onChange={(value) => {
              setRating(value === null ? null : String(value));
              void patch({ rating: value }, "rating");
            }}
          />
        </div>
      </div>

      <div className={isGame || hideTotalTime ? "" : "grid grid-cols-2 gap-3"}>
        {!isGame ? (
          <div className="space-y-1.5">
            <Label>{section.progressLabel}</Label>
            <div className="flex items-center gap-1.5">
              <Input
                type="number"
                min={0}
                value={progress}
                onChange={(event) => setProgress(event.target.value)}
                onBlur={() => {
                  if (String(entry.progress ?? "") !== progress) {
                    void patch({ progress: progress === "" ? null : Number(progress) }, "progress");
                  }
                }}
                placeholder="0"
              />
              <span className="text-xs text-muted">/</span>
              <Input
                type="number"
                min={0}
                value={totalInput}
                onChange={(event) => setTotalInput(event.target.value)}
                onBlur={() => {
                  if (String(total ?? "") !== totalInput) {
                    void patch({ progressTotal: totalInput === "" ? null : Number(totalInput) }, "total");
                  }
                }}
                placeholder="总量"
              />
            </div>
          </div>
        ) : null}
        {!hideTotalTime ? (
          <div className="space-y-1.5">
            <Label>{isGame ? "累计时长（小时）" : "累计时长（分钟）"}</Label>
            <div className="flex gap-1.5">
              <Input
                type="number"
                min={0}
                step={isGame ? "0.1" : "1"}
                value={timeInput}
                onChange={(event) => setTimeInput(event.target.value)}
                onBlur={(event) => {
                  const raw = Number(event.target.value);
                  const minutes = Number.isFinite(raw) ? Math.round(isGame ? raw * 60 : raw) : 0;
                  void patch({ totalTimeMin: minutes || null }, "time");
                }}
                placeholder="0"
              />
              {busy === "time" ? <Loader2 className="mt-2 size-3.5 animate-spin text-muted" /> : null}
            </div>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>开始日期</Label>
          <Input
            type="date"
            value={startedAt}
            max={todayISO()}
            onChange={(event) => {
              setStartedAt(event.target.value);
              setUnknownDate(false);
              previousDates.current = null;
              void patch({ startedAt: event.target.value || null }, "started");
            }}
          />
        </div>
        <div className="space-y-1.5">
          <Label>完成日期</Label>
          <Input
            type="date"
            value={finishedAt}
            max={todayISO()}
            onChange={(event) => {
              setFinishedAt(event.target.value);
              setUnknownDate(false);
              previousDates.current = null;
              void patch({ finishedAt: event.target.value || null }, "finished");
            }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          id={`unknown-date-${entry.id}`}
          type="checkbox"
          checked={unknownDate}
          disabled={!releaseDay || busy !== null}
          onChange={(event) => {
            const checked = event.target.checked;
            if (!releaseDay) return;
            setUnknownDate(checked);
            if (checked) {
              previousDates.current = { startedAt, finishedAt };
              setStartedAt(releaseDay);
              setFinishedAt(releaseDay);
              void patch({ startedAt: releaseDay, finishedAt: releaseDay }, "unknown-date");
            } else {
              const previous = previousDates.current;
              previousDates.current = null;
              if (!previous) return;
              setStartedAt(previous.startedAt);
              setFinishedAt(previous.finishedAt);
              void patch(
                {
                  startedAt: previous.startedAt || null,
                  finishedAt: previous.finishedAt || null,
                },
                "unknown-date",
              );
            }
          }}
          className="size-3.5 cursor-pointer rounded border-line accent-[var(--section)] disabled:cursor-not-allowed disabled:opacity-40"
        />
        <label
          htmlFor={`unknown-date-${entry.id}`}
          className="cursor-pointer text-xs text-muted"
        >
          不记得完成日期
        </label>
        <span className="text-xs text-muted/70">
          {releaseDay
            ? `勾选后开始/完成日期设为 ${releaseDay}`
            : releaseLoading
              ? "正在读取发布日期…"
              : "该条目没有发布日期"}
        </span>
      </div>

      {isGame ? (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>通关情况</Label>
            <Select
              value={completion}
              onChange={(value) => {
                setCompletion(value as typeof completion);
                void patch({ completion: value }, "completion");
              }}
              aria-label="通关情况"
              options={[
                { value: "none", label: "未通关" },
                { value: "main", label: "主线通关" },
                { value: "main_extra", label: "主线 + 支线" },
                { value: "completionist", label: "全成就 / 全收集" },
              ]}
            />
          </div>
          <div className="space-y-1.5">
            <Label>平台</Label>
            <Input
              value={platform}
              onChange={(event) => setPlatform(event.target.value)}
              onBlur={() => {
                if ((entry.platform ?? "") !== platform) void patch({ platform: platform || null }, "platform");
              }}
              placeholder="Steam / PS5 / Switch…"
            />
          </div>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label>私人备注</Label>
        <Textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          onBlur={() => {
            if ((entry.privateNote ?? "") !== note) void patch({ privateNote: note }, "note");
          }}
          placeholder="只给自己看的笔记…"
          className="min-h-20 text-[13px]"
        />
      </div>

      <div className="flex items-center justify-between border-t border-line pt-4 text-xs text-muted">
        <span>
          更新于 {entry.updatedAt ? new Date(entry.updatedAt).toLocaleDateString("zh-CN") : "—"}
        </span>
        <span className="inline-flex items-center gap-1">
          {busy ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}
          自动保存
        </span>
      </div>
    </div>
  );
}
