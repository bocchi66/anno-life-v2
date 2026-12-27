"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  CalendarRange,
  CheckCircle2,
  Flame,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  StickyNote,
} from "lucide-react";
import { toast } from "sonner";
import type { ReviewPeriodType } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/skeleton";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { cn, formatRelative } from "@/lib/utils";
import {
  PERIOD_TYPE_META,
  suggestPeriodKey,
  type PeriodicReviewItem,
} from "./types";

const FILTER_TABS: Array<{ key: "all" | ReviewPeriodType; label: string }> = [
  { key: "all", label: "全部" },
  { key: "weekly", label: "周度" },
  { key: "monthly", label: "月度" },
  { key: "quarterly", label: "季度" },
  { key: "yearly", label: "年度" },
];

const QUICK_PERIODS: ReviewPeriodType[] = ["weekly", "monthly", "quarterly", "yearly"];

export function ReviewsWorkspace({
  initialReviews,
  todayYmd,
}: {
  initialReviews: PeriodicReviewItem[];
  todayYmd: string;
}) {
  const router = useRouter();
  const [reviews, setReviews] = useState<PeriodicReviewItem[]>(initialReviews);
  const [typeFilter, setTypeFilter] = useState<"all" | ReviewPeriodType>("all");
  const [quickBusy, setQuickBusy] = useState<ReviewPeriodType | null>(null);

  // Custom create dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [periodType, setPeriodType] = useState<ReviewPeriodType>("weekly");
  const [periodKey, setPeriodKey] = useState(() => suggestPeriodKey("weekly", todayYmd));
  const [customTitle, setCustomTitle] = useState("");
  const [creating, setCreating] = useState(false);

  const visibleReviews = useMemo(() => {
    if (typeFilter === "all") return reviews;
    return reviews.filter((r) => r.periodType === typeFilter);
  }, [reviews, typeFilter]);

  async function openOrCreatePeriod(type: ReviewPeriodType) {
    if (quickBusy) return;
    setQuickBusy(type);
    const key = suggestPeriodKey(type, todayYmd);
    try {
      const review = await apiFetch<PeriodicReviewItem>("/api/periodic-reviews", {
        method: "POST",
        ...jsonBody({ periodType: type, periodKey: key }),
      });
      setReviews((prev) =>
        prev.some((r) => r.id === review.id) ? prev : [review, ...prev],
      );
      router.push(`/reviews/${review.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "生成复盘失败");
    } finally {
      setQuickBusy(null);
    }
  }

  async function submitCustom(event: React.FormEvent) {
    event.preventDefault();
    if (!periodKey.trim()) return;
    setCreating(true);
    try {
      const review = await apiFetch<PeriodicReviewItem>("/api/periodic-reviews", {
        method: "POST",
        ...jsonBody({
          periodType,
          periodKey: periodKey.trim(),
          ...(customTitle.trim() ? { title: customTitle.trim() } : {}),
        }),
      });
      setReviews((prev) =>
        prev.some((r) => r.id === review.id) ? prev : [review, ...prev],
      );
      setDialogOpen(false);
      router.push(`/reviews/${review.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "创建复盘失败");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="fade-up space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow">GROWTH · REVIEWS</p>
          <h1 className="display mt-1.5 text-3xl leading-[1.1] sm:text-[2.5rem]">周期复盘力</h1>
          <p className="mt-2 text-sm text-muted">
            按周、月、季、年自动汇聚待办、习惯、闪念与兴趣档案数据，沉淀阶段性反思。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {QUICK_PERIODS.map((type) => {
            const meta = PERIOD_TYPE_META[type];
            const busy = quickBusy === type;
            return (
              <Button
                key={type}
                type="button"
                size="sm"
                variant="outline"
                disabled={Boolean(quickBusy)}
                onClick={() => void openOrCreatePeriod(type)}
              >
                {busy ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Sparkles className="size-3.5 text-[var(--accent)]" />
                )}
                {meta.short}复盘
              </Button>
            );
          })}
          <Button
            type="button"
            size="sm"
            variant="accent"
            onClick={() => {
              setPeriodType("weekly");
              setPeriodKey(suggestPeriodKey("weekly", todayYmd));
              setCustomTitle("");
              setDialogOpen(true);
            }}
          >
            <Plus className="size-3.5" />
            自定义周期
          </Button>
        </div>
      </header>

      <div className="flex items-center justify-between gap-3">
        <div
          data-surface="well"
          className="inline-flex rounded-[var(--primitive-radius-control)] p-1"
        >
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setTypeFilter(tab.key)}
              data-surface={typeFilter === tab.key ? "control" : undefined}
              className={cn(
                "rounded-[var(--primitive-radius-item)] px-3 py-1 text-xs font-medium transition-colors",
                typeFilter === tab.key ? "text-ink" : "text-muted hover:text-ink",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="font-mono text-xs text-muted">
          共 {visibleReviews.length} 份复盘
        </span>
      </div>

      {visibleReviews.length === 0 ? (
        <EmptyState
          icon={<RotateCcw className="size-8" />}
          title="还没有周期复盘"
          description="点击右上角「本周复盘 / 本月复盘」，系统会自动汇总当前周期的工作台指标并创建复盘文档。"
          action={
            <Button
              size="sm"
              variant="accent"
              onClick={() => void openOrCreatePeriod("weekly")}
            >
              <Sparkles className="size-3.5" />
              立即开启本周复盘
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleReviews.map((review) => {
            const meta = PERIOD_TYPE_META[review.periodType];
            const snap = review.metricsSnapshot;
            return (
              <Link
                key={review.id}
                href={`/reviews/${review.id}`}
                className="surface-card group flex flex-col justify-between p-5 transition-colors hover:border-line-strong"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                          meta.toneClass,
                        )}
                      >
                        {meta.label}
                      </span>
                      <span className="font-mono text-xs text-muted">
                        {review.periodKey}
                      </span>
                    </div>
                    <ArrowUpRight className="size-4 text-muted/40 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink" />
                  </div>

                  <h2 className="mt-3 text-base font-semibold tracking-tight text-ink group-hover:text-[var(--accent)]">
                    {review.title}
                  </h2>

                  <p className="mt-1 inline-flex items-center gap-1.5 font-mono text-xs text-muted">
                    <CalendarRange className="size-3.5" />
                    {review.startDate} ~ {review.endDate}
                  </p>

                  {review.highlights ? (
                    <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-ink-soft">
                      {review.highlights}
                    </p>
                  ) : null}
                </div>

                <div className="mt-4 space-y-2.5 border-t border-line/70 pt-3">
                  {snap ? (
                    <div className="grid grid-cols-3 gap-2 font-mono text-xs text-muted">
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="size-3 text-[var(--apple-blue)]" />
                        {snap.tasksCompleted} 待办
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Flame className="size-3 text-[var(--apple-orange)]" />
                        {snap.habitCheckIns} 打卡
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <StickyNote className="size-3 text-[var(--apple-green)]" />
                        {snap.memosCreated} 闪念
                      </span>
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between text-xs text-muted">
                    <div className="flex items-center gap-0.5">
                      {review.rating ? (
                        Array.from({ length: 5 }, (_, idx) => (
                          <Star
                            key={idx}
                            className={cn(
                              "size-3",
                              idx < review.rating!
                                ? "fill-[var(--apple-orange)] text-[var(--apple-orange)]"
                                : "text-muted/30",
                            )}
                          />
                        ))
                      ) : (
                        <span>未评分</span>
                      )}
                    </div>
                    <span className="font-mono">{formatRelative(review.updatedAt)}</span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent title="创建自定义周期复盘">
          <form onSubmit={submitCustom} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>周期粒度</Label>
                <Select
                  value={periodType}
                  onChange={(v) => {
                    const nextType = v as ReviewPeriodType;
                    setPeriodType(nextType);
                    setPeriodKey(suggestPeriodKey(nextType, todayYmd));
                  }}
                  size="sm"
                  options={[
                    { value: "weekly", label: "周度复盘" },
                    { value: "monthly", label: "月度复盘" },
                    { value: "quarterly", label: "季度复盘" },
                    { value: "yearly", label: "年度复盘" },
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <Label>周期标识</Label>
                <Input
                  value={periodKey}
                  onChange={(e) => setPeriodKey(e.target.value)}
                  placeholder={PERIOD_TYPE_META[periodType].placeholder}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>复盘标题（留空则自动生成）</Label>
              <Input
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="例如：2026 年冲刺周复盘"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                取消
              </Button>
              <Button
                type="submit"
                size="sm"
                variant="accent"
                loading={creating}
                disabled={!periodKey.trim()}
              >
                生成复盘
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
