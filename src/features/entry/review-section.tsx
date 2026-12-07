"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Ban, PenLine, SquarePen, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import { Textarea, Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { formatDate } from "@/lib/utils";
import type { Review } from "@/db/schema";

export function ReviewSection({
  entryId,
  reviews,
  rating,
}: {
  entryId: string;
  reviews: Review[];
  rating?: string | null;
}) {
  const router = useRouter();
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [spoiler, setSpoiler] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editSpoiler, setEditSpoiler] = useState(false);
  const [editBusy, setEditBusy] = useState(false);

  function startEdit(review: Review) {
    setEditingId(review.id);
    setEditTitle(review.title ?? "");
    setEditBody(review.body);
    setEditSpoiler(review.spoiler);
    setRevealed((value) => ({ ...value, [review.id]: true }));
  }

  function cancelEdit() {
    setEditingId(null);
    setEditBody("");
    setEditTitle("");
    setEditSpoiler(false);
  }

  async function saveEdit(id: string) {
    if (!editBody.trim()) return;
    setEditBusy(true);
    try {
      await apiFetch(`/api/reviews/${id}`, {
        method: "PATCH",
        ...jsonBody({
          title: editTitle.trim() || null,
          body: editBody,
          spoiler: editSpoiler,
        }),
      });
      toast.success("感想已更新");
      cancelEdit();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setEditBusy(false);
    }
  }

  async function submit() {
    if (!body.trim()) return;
    setBusy(true);
    try {
      await apiFetch(`/api/entries/${entryId}/reviews`, {
        method: "POST",
        ...jsonBody({ title: title || undefined, body, spoiler, ratingSnapshot: rating }),
      });
      toast.success("感想已保存");
      setBody("");
      setTitle("");
      setSpoiler(false);
      setComposing(false);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await apiFetch(`/api/reviews/${id}`, { method: "DELETE" });
      toast.success("已删除感想");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    }
  }

  const ordered = [...reviews].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <p className="eyebrow">REVIEW</p>
          <h2 className="display mt-1 text-2xl">感想</h2>
        </div>
        <Button size="sm" variant="outline" onClick={() => setComposing((value) => !value)}>
          <PenLine className="size-3.5" />
          {composing ? "收起" : "写点什么"}
        </Button>
      </div>

      {composing ? (
        <div className="mt-5 space-y-3 rounded-xl border border-line bg-surface/60 p-4">
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="标题（可选）"
            className="border-0 border-b border-line bg-transparent px-0 focus-visible:ring-0"
          />
          <Textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder="支持 Markdown。写下你的观后感、游戏感想、读书笔记…"
            className="min-h-40 border-0 bg-transparent px-0 focus-visible:ring-0"
          />
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs text-muted">
              <Switch checked={spoiler} onCheckedChange={setSpoiler} />
              包含剧透
            </label>
            <Button size="sm" onClick={submit} disabled={busy || !body.trim()}>
              {busy ? "保存中…" : "保存感想"}
            </Button>
          </div>
        </div>
      ) : null}

      {reviews.length === 0 && !composing ? (
        <p className="mt-5 rounded-xl border border-dashed border-line px-5 py-10 text-center text-sm text-muted">
          还没有长评。写一段，给以后的自己看。
        </p>
      ) : null}

      <div className="mt-5 space-y-6">
        {ordered.map((review) => {
          const hidden = review.spoiler && !revealed[review.id];
          const editing = editingId === review.id;
          return (
            <article key={review.id} className="group relative rounded-xl border border-line bg-surface/40 p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    {editing ? (
                      <h3 className="display text-lg">编辑感想</h3>
                    ) : review.title ? (
                      <h3 className="display text-lg">{review.title}</h3>
                    ) : null}
                    {review.spoiler && !editing ? (
                      <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[11px] text-amber-300">
                        剧透
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 font-mono text-xs text-muted">
                    {formatDate(review.createdAt)}
                    {review.ratingSnapshot ? ` · ★ ${Number(review.ratingSnapshot).toFixed(1)}` : ""}
                  </p>
                </div>
                {!editing ? (
                  <div className="flex items-center gap-0.5">
                    <button
                      onClick={() => startEdit(review)}
                      className="rounded p-1 text-muted/30 transition-colors hover:text-ink"
                      aria-label="编辑感想"
                    >
                      <SquarePen className="size-3.5" />
                    </button>
                    <button
                      onClick={() => remove(review.id)}
                      className="rounded p-1 text-muted/30 transition-colors hover:text-rose-400"
                      aria-label="删除感想"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ) : null}
              </div>

              {editing ? (
                <div className="mt-4 space-y-3">
                  <Input
                    value={editTitle}
                    onChange={(event) => setEditTitle(event.target.value)}
                    placeholder="标题（可选）"
                    className="border-0 border-b border-line bg-transparent px-0 focus-visible:ring-0"
                  />
                  <Textarea
                    value={editBody}
                    onChange={(event) => setEditBody(event.target.value)}
                    onKeyDown={(event) => {
                      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                        event.preventDefault();
                        void saveEdit(review.id);
                      }
                    }}
                    placeholder="支持 Markdown。"
                    className="min-h-40 border-0 bg-transparent px-0 focus-visible:ring-0"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-xs text-muted">
                      <Switch checked={editSpoiler} onCheckedChange={setEditSpoiler} />
                      包含剧透
                    </label>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="outline" onClick={cancelEdit} disabled={editBusy}>
                        取消
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => saveEdit(review.id)}
                        disabled={editBusy || !editBody.trim()}
                      >
                        {editBusy ? "保存中…" : "保存修改"}
                      </Button>
                    </div>
                  </div>
                </div>
              ) : hidden ? (
                <button
                  onClick={() => setRevealed((value) => ({ ...value, [review.id]: true }))}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-line py-8 text-xs text-muted transition-colors hover:text-ink"
                >
                  <Ban className="size-4" /> 包含剧透，点击展开
                </button>
              ) : (
                <div className="markdown mt-3">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{review.body}</ReactMarkdown>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
