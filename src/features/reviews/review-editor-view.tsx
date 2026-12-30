"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarRange,
  Check,
  Columns2,
  Download,
  Eye,
  ImagePlus,
  Loader2,
  PenLine,
  RefreshCw,
  Star,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { MarkdownContent } from "@/components/markdown-content";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch, jsonBody } from "@/lib/client-api";
import {
  extractImageFilesFromDataTransfer,
  insertMarkdownImagesAtCursor,
  uploadMarkdownImages,
} from "@/lib/markdown-images";
import { cn, formatHours, formatRelative } from "@/lib/utils";
import { PERIOD_TYPE_META, type PeriodicReviewItem } from "./types";

type MdMode = "edit" | "split" | "preview";

export function ReviewEditorView({
  initialReview,
}: {
  initialReview: PeriodicReviewItem;
}) {
  const router = useRouter();
  const [review, setReview] = useState<PeriodicReviewItem>(initialReview);
  const [title, setTitle] = useState(initialReview.title);
  const [highlights, setHighlights] = useState(initialReview.highlights ?? "");
  const [challenges, setChallenges] = useState(initialReview.challenges ?? "");
  const [nextFocus, setNextFocus] = useState(initialReview.nextFocus ?? "");
  const [summaryMd, setSummaryMd] = useState(initialReview.summaryMd);
  const [rating, setRating] = useState<number | null>(initialReview.rating);

  const [mdMode, setMdMode] = useState<MdMode>("split");
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [summaryDragOver, setSummaryDragOver] = useState(false);
  const summaryTextareaRef = useRef<HTMLTextAreaElement>(null);
  const summaryFileInputRef = useRef<HTMLInputElement>(null);

  async function handleSummaryImageFiles(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return;
    const el = summaryTextareaRef.current;
    const selStart = el?.selectionStart ?? summaryMd.length;
    const selEnd = el?.selectionEnd ?? summaryMd.length;

    setUploadingImage(true);
    try {
      const uploaded = await uploadMarkdownImages(images, "periodic_review", review.id);
      if (uploaded.length === 0) return;
      const { nextValue, nextCursor } = insertMarkdownImagesAtCursor(
        summaryMd,
        selStart,
        selEnd,
        uploaded,
      );
      setSummaryMd(nextValue);
      toast.success(`已插入 ${uploaded.length} 张图片`);
      window.requestAnimationFrame(() => {
        const target = summaryTextareaRef.current;
        if (target) {
          target.focus();
          target.setSelectionRange(nextCursor, nextCursor);
        }
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "图片上传失败");
    } finally {
      setUploadingImage(false);
    }
  }

  const periodMeta = PERIOD_TYPE_META[review.periodType];
  const snap = review.metricsSnapshot;

  async function saveReview() {
    if (!title.trim()) return;
    setSaving(true);
    try {
      const updated = await apiFetch<PeriodicReviewItem>(
        `/api/periodic-reviews/${review.id}`,
        {
          method: "PATCH",
          ...jsonBody({
            title: title.trim(),
            highlights: highlights.trim() || null,
            challenges: challenges.trim() || null,
            nextFocus: nextFocus.trim() || null,
            summaryMd,
            rating,
          }),
        },
      );
      setReview(updated);
      toast.success("复盘内容已保存");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存复盘失败");
    } finally {
      setSaving(false);
    }
  }

  async function refreshMetrics() {
    setRefreshing(true);
    try {
      const updated = await apiFetch<PeriodicReviewItem>(
        `/api/periodic-reviews/${review.id}/refresh-metrics`,
        { method: "POST" },
      );
      setReview(updated);
      toast.success("已同步最新工作台数据快照");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "刷新指标失败");
    } finally {
      setRefreshing(false);
    }
  }

  async function deleteReview() {
    setDeleting(true);
    try {
      await apiFetch(`/api/periodic-reviews/${review.id}`, { method: "DELETE" });
      toast.success("复盘已删除");
      router.push("/reviews");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  }

  function exportMarkdown() {
    const lines = [
      `# ${title.trim() || review.title}`,
      "",
      `- 周期：${periodMeta.label}（${review.periodKey} · ${review.startDate} ~ ${review.endDate}）`,
      `- 满意度：${rating ? `${rating} / 5` : "未评分"}`,
      "",
    ];

    if (snap) {
      lines.push(
        "## 周期数据快照",
        "",
        `- 待办完成 / 新建：${snap.tasksCompleted} / ${snap.tasksCreated}`,
        `- 习惯打卡 / 目标：${snap.habitCheckIns} / ${snap.habitTargetTotal}`,
        `- 闪念 / 文档：${snap.memosCreated} 条 / ${snap.docsUpdated} 篇`,
        `- 兴趣档案完成 / 时长：${snap.archiveCompleted} 部 / ${formatHours(snap.archiveLoggedMin)}`,
        `- 进行中目标均进度：${snap.activeGoalsAvgProgress}% · 完成项目：${snap.projectsCompleted} 个`,
        "",
      );
    }

    if (highlights.trim()) {
      lines.push("## 高光与成果", "", highlights.trim(), "");
    }
    if (challenges.trim()) {
      lines.push("## 问题与卡点", "", challenges.trim(), "");
    }
    if (nextFocus.trim()) {
      lines.push("## 下期核心重点", "", nextFocus.trim(), "");
    }
    if (summaryMd.trim()) {
      lines.push("## 总结与思考", "", summaryMd.trim(), "");
    }

    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${review.periodKey}-review.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="fade-up space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/reviews"
          className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-3.5" /> 返回复盘列表
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={refreshing}
            onClick={() => void refreshMetrics()}
          >
            {refreshing ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            刷新数据快照
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={exportMarkdown}>
            <Download className="size-3.5" /> 导出 .md
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="text-[var(--apple-red)]"
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 className="size-3.5" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="accent"
            loading={saving}
            onClick={() => void saveReview()}
          >
            <Check className="size-3.5" /> 保存复盘
          </Button>
        </div>
      </div>

      <section className="surface-card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-xs font-medium",
                periodMeta.toneClass,
              )}
            >
              {periodMeta.label}
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-muted">
              <CalendarRange className="size-3.5" />
              {review.periodKey} · {review.startDate} ~ {review.endDate}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="mr-1 text-xs text-muted">周期评分</span>
            {Array.from({ length: 5 }, (_, idx) => {
              const score = idx + 1;
              const filled = rating !== null && score <= rating;
              return (
                <button
                  key={score}
                  type="button"
                  onClick={() => setRating(rating === score ? null : score)}
                  aria-label={`评分 ${score} 星`}
                  className="p-0.5 transition-transform hover:scale-110"
                >
                  <Star
                    className={cn(
                      "size-4",
                      filled
                        ? "fill-[var(--apple-orange)] text-[var(--apple-orange)]"
                        : "text-muted/35",
                    )}
                  />
                </button>
              );
            })}
          </div>
        </div>

        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="text-xl font-semibold tracking-tight"
          aria-label="复盘标题"
        />
      </section>

      {snap ? (
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-medium text-ink">周期数据快照</h2>
            <span className="font-mono text-xs text-muted">
              快照生成于 {formatRelative(snap.capturedAt)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <MetricCard
              label="完成 / 新增待办"
              value={`${snap.tasksCompleted}`}
              sub={`/ ${snap.tasksCreated} 新建`}
            />
            <MetricCard
              label="习惯打卡"
              value={`${snap.habitCheckIns}`}
              sub={`/ ${snap.habitTargetTotal} 目标`}
            />
            <MetricCard
              label="闪念 / 长文档"
              value={`${snap.memosCreated}`}
              sub={`条 · ${snap.docsUpdated} 篇更新`}
            />
            <MetricCard
              label="兴趣档案完结"
              value={`${snap.archiveCompleted}`}
              sub={`部 · ${formatHours(snap.archiveLoggedMin)}`}
            />
            <MetricCard
              label="进行中 OKR 均进度"
              value={`${snap.activeGoalsAvgProgress}%`}
              sub="当前活跃目标"
            />
            <MetricCard
              label="完成项目"
              value={`${snap.projectsCompleted}`}
              sub="个项目收尾"
            />
          </div>
        </section>
      ) : null}

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="surface-card space-y-2 p-4">
          <Label className="text-xs font-semibold text-ink">高光与成果</Label>
          <Textarea
            value={highlights}
            onChange={(e) => setHighlights(e.target.value)}
            className="min-h-36"
            placeholder="这段时间最满意的推进、突破或值得记住的瞬间…"
          />
        </div>
        <div className="surface-card space-y-2 p-4">
          <Label className="text-xs font-semibold text-ink">问题与卡点</Label>
          <Textarea
            value={challenges}
            onChange={(e) => setChallenges(e.target.value)}
            className="min-h-36"
            placeholder="遇到什么阻塞、习惯为什么断签、哪些判断有偏差…"
          />
        </div>
        <div className="surface-card space-y-2 p-4">
          <Label className="text-xs font-semibold text-ink">下期核心重点</Label>
          <Textarea
            value={nextFocus}
            onChange={(e) => setNextFocus(e.target.value)}
            className="min-h-36"
            placeholder="下一周期只做最重要的 1–3 件事是什么…"
          />
        </div>
      </section>

      <section className="surface-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
          <div>
            <p className="text-sm font-semibold text-ink">自由总结（Markdown）</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={summaryFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (files.length > 0) void handleSummaryImageFiles(files);
              }}
            />
            {mdMode !== "preview" ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={uploadingImage}
                onClick={() => summaryFileInputRef.current?.click()}
              >
                {uploadingImage ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <ImagePlus className="size-3.5" />
                )}
                上传图片
              </Button>
            ) : null}
            <Tabs
              variant="segmented"
              size="sm"
              value={mdMode}
              onValueChange={(v) => setMdMode(v as MdMode)}
            >
              <TabsList>
                <TabsTrigger value="edit">
                  <PenLine /> 编辑
                </TabsTrigger>
                <TabsTrigger value="split">
                  <Columns2 /> 分栏
                </TabsTrigger>
                <TabsTrigger value="preview">
                  <Eye /> 预览
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </div>

        <div
          className={cn(
            "grid min-h-[320px] divide-y divide-line lg:divide-x lg:divide-y-0",
            mdMode === "split" ? "lg:grid-cols-2" : "grid-cols-1",
          )}
        >
          {mdMode !== "preview" ? (
            <textarea
              ref={summaryTextareaRef}
              value={summaryMd}
              onChange={(e) => setSummaryMd(e.target.value)}
              onPaste={(e) => {
                const files = extractImageFilesFromDataTransfer(e.clipboardData);
                if (files.length > 0) {
                  e.preventDefault();
                  void handleSummaryImageFiles(files);
                }
              }}
              onDragOver={(e) => {
                if (Array.from(e.dataTransfer.types ?? []).includes("Files")) {
                  e.preventDefault();
                  if (!summaryDragOver) setSummaryDragOver(true);
                }
              }}
              onDragLeave={() => {
                if (summaryDragOver) setSummaryDragOver(false);
              }}
              onDrop={(e) => {
                const files = extractImageFilesFromDataTransfer(e.dataTransfer);
                setSummaryDragOver(false);
                if (files.length > 0) {
                  e.preventDefault();
                  void handleSummaryImageFiles(files);
                }
              }}
              placeholder="用 Markdown 写下本周期的完整复盘与洞见（支持点击上传、粘贴或拖拽图片）…"
              className={cn(
                "min-h-[320px] w-full resize-y bg-transparent p-5 font-mono text-sm leading-relaxed text-ink outline-none placeholder:text-muted/60",
                summaryDragOver && "bg-[var(--primitive-info-surface)]/25 ring-2 ring-inset ring-[var(--accent)]",
              )}
            />
          ) : null}

          {mdMode !== "edit" ? (
            <div className="prose-notes min-h-[320px] p-5 text-sm leading-relaxed text-ink-soft">
              {summaryMd.trim() ? (
                <MarkdownContent content={summaryMd} />
              ) : (
                <p className="text-muted/70">暂无总结内容，可在左侧开始撰写…</p>
              )}
            </div>
          ) : null}
        </div>
      </section>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        onConfirm={() => void deleteReview()}
        loading={deleting}
        title={`删除「${review.title}」？`}
        description="复盘记录将被永久删除（不会影响实际待办、习惯与档案数据）。"
      />
    </div>
  );
}

function MetricCard({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="surface-card p-3.5">
      <p className="text-xs text-muted">{label}</p>
      <p className="display mt-2 text-2xl leading-none tabular-nums text-ink">{value}</p>
      <p className="mt-1 font-mono text-[11px] text-muted">{sub}</p>
    </div>
  );
}
