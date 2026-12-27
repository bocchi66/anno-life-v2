"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Hash, ImagePlus, Loader2, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { uploadImageFile, type MemoAttachment } from "./types";

const CURSOR_HASH_RE = /(?:^|[\s(（【\[,，;；:：])#([^\s#]{0,32})$/;

export function MemoComposer({
  initialContent = "",
  initialAttachments = [],
  availableTags = [],
  placeholder = "记下此刻的想法、摘抄或灵感… 支持 Markdown 与 #标签，可直接粘贴图片（⌘/Ctrl+Enter 发送）",
  submitLabel = "发布",
  onSubmit,
  onCancel,
  autoFocus = false,
}: {
  initialContent?: string;
  initialAttachments?: MemoAttachment[];
  availableTags?: string[];
  placeholder?: string;
  submitLabel?: string;
  onSubmit: (payload: { content: string; attachmentIds: string[]; attachments: MemoAttachment[] }) => Promise<void>;
  onCancel?: () => void;
  autoFocus?: boolean;
}) {
  const [content, setContent] = useState(initialContent);
  const [cursorPos, setCursorPos] = useState(initialContent.length);
  const [attachments, setAttachments] = useState<MemoAttachment[]>(initialAttachments);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showTags, setShowTags] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sessionUploadedIdsRef = useRef<Set<string>>(new Set());

  const activeHashMatch = useMemo(() => {
    const beforeCursor = content.slice(0, Math.min(cursorPos, content.length));
    const match = CURSOR_HASH_RE.exec(beforeCursor);
    if (!match) return null;
    const prefix = match[1] ?? "";
    const hashEnd = beforeCursor.length;
    const hashStart = hashEnd - prefix.length - 1;
    return { start: hashStart, end: hashEnd, prefix };
  }, [content, cursorPos]);

  const suggestedTags = useMemo(() => {
    if (activeHashMatch) {
      const q = activeHashMatch.prefix.toLowerCase();
      return availableTags
        .filter((t) => t.toLowerCase().includes(q))
        .slice(0, 8);
    }
    if (showTags) return availableTags.slice(0, 10);
    return [];
  }, [activeHashMatch, availableTags, showTags]);

  useEffect(() => {
    setActiveSuggestionIdx(0);
  }, [activeHashMatch?.prefix, showTags]);

  async function handleFiles(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return;

    setUploading(true);
    try {
      const uploaded = await Promise.all(images.map((file) => uploadImageFile(file, "memo")));
      for (const item of uploaded) {
        sessionUploadedIdsRef.current.add(item.id);
      }
      setAttachments((prev) => [...prev, ...uploaded]);
      toast.success(`已上传 ${uploaded.length} 张图片`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "图片上传失败");
    } finally {
      setUploading(false);
    }
  }

  function handlePaste(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = Array.from(event.clipboardData?.items ?? []);
    const files = items
      .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (files.length > 0) {
      event.preventDefault();
      void handleFiles(files);
    }
  }

  function insertTag(tag: string) {
    let nextValue = content;
    let nextCaret = content.length;

    if (activeHashMatch) {
      const before = content.slice(0, activeHashMatch.start);
      const after = content.slice(activeHashMatch.end);
      const needsSpace = after.length === 0 || !/^\s/.test(after);
      const inserted = `#${tag}${needsSpace ? " " : ""}`;
      nextValue = `${before}${inserted}${after}`;
      nextCaret = before.length + inserted.length;
    } else {
      const pos = Math.min(cursorPos, content.length);
      const before = content.slice(0, pos);
      const after = content.slice(pos);
      const leadSpace = before && !/\s$/.test(before) ? " " : "";
      const trailSpace = after.length === 0 || !/^\s/.test(after) ? " " : "";
      const inserted = `${leadSpace}#${tag}${trailSpace}`;
      nextValue = `${before}${inserted}${after}`;
      nextCaret = before.length + inserted.length;
    }

    setContent(nextValue);
    setCursorPos(nextCaret);
    setShowTags(false);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      }
    });
  }

  async function submit() {
    const trimmed = content.trim();
    if (!trimmed) return;
    setSubmitting(true);
    try {
      await onSubmit({
        content: trimmed,
        attachmentIds: attachments.map((a) => a.id),
        attachments,
      });
      if (!initialContent) {
        setContent("");
        setCursorPos(0);
        setAttachments([]);
        setShowTags(false);
        sessionUploadedIdsRef.current.clear();
      }
    } finally {
      setSubmitting(false);
    }
  }

  function syncCursor(el: HTMLTextAreaElement) {
    setCursorPos(el.selectionStart ?? el.value.length);
  }

  return (
    <div className="surface-card p-4">
      <textarea
        ref={textareaRef}
        autoFocus={autoFocus}
        value={content}
        onChange={(e) => {
          setContent(e.target.value);
          setCursorPos(e.target.selectionStart ?? e.target.value.length);
        }}
        onClick={(e) => syncCursor(e.currentTarget)}
        onKeyUp={(e) => syncCursor(e.currentTarget)}
        onSelect={(e) => syncCursor(e.currentTarget)}
        onPaste={handlePaste}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            void submit();
            return;
          }

          if (suggestedTags.length > 0 && (activeHashMatch || showTags)) {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiveSuggestionIdx((prev) => (prev + 1) % suggestedTags.length);
              return;
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveSuggestionIdx(
                (prev) => (prev - 1 + suggestedTags.length) % suggestedTags.length,
              );
              return;
            }
            if ((e.key === "Enter" || e.key === "Tab") && activeHashMatch) {
              const chosen = suggestedTags[activeSuggestionIdx];
              if (chosen) {
                e.preventDefault();
                insertTag(chosen);
                return;
              }
            }
            if (e.key === "Escape") {
              e.preventDefault();
              setShowTags(false);
              return;
            }
          }
        }}
        placeholder={placeholder}
        rows={initialContent ? 4 : 3}
        className="w-full resize-y bg-transparent text-[15px] leading-relaxed text-ink outline-none placeholder:text-muted/70"
      />

      {attachments.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="group relative size-18 overflow-hidden rounded-xl border border-line bg-surface-2"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={att.url}
                alt={att.filename}
                width={72}
                height={72}
                loading="lazy"
                decoding="async"
                className="size-full object-cover"
              />
              <button
                type="button"
                onClick={() => {
                  setAttachments((prev) => prev.filter((a) => a.id !== att.id));
                  if (sessionUploadedIdsRef.current.has(att.id)) {
                    sessionUploadedIdsRef.current.delete(att.id);
                    void fetch(`/api/uploads/${att.id}`, { method: "DELETE" }).catch(() => {});
                  }
                }}
                className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-black/65 text-white opacity-0 transition-opacity group-hover:opacity-100"
                aria-label="移除图片"
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {suggestedTags.length > 0 ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-2.5">
          {suggestedTags.map((tag, idx) => {
            const highlighted = activeHashMatch && idx === activeSuggestionIdx;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => insertTag(tag)}
                className={cn(
                  "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium transition-colors",
                  highlighted
                    ? "border-[color-mix(in_srgb,var(--section)_55%,transparent)] bg-[color-mix(in_srgb,var(--section)_20%,transparent)] text-[var(--section)] ring-1 ring-[color-mix(in_srgb,var(--section)_35%,transparent)]"
                    : "border-[color-mix(in_srgb,var(--section)_24%,transparent)] bg-[color-mix(in_srgb,var(--section)_10%,transparent)] text-[var(--section)] hover:bg-[color-mix(in_srgb,var(--section)_18%,transparent)]",
                )}
              >
                <span className="mr-0.5 opacity-65">#</span>
                {tag}
              </button>
            );
          })}
          {activeHashMatch ? (
            <span className="ml-auto hidden font-mono text-[11px] text-muted sm:inline">
              ↑↓ 选择 · Enter/Tab 插入
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <div className="flex items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (files.length > 0) void handleFiles(files);
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />}
            图片
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              if (!activeHashMatch) {
                const pos = Math.min(cursorPos, content.length);
                const before = content.slice(0, pos);
                const after = content.slice(pos);
                const lead = before && !/\s$/.test(before) ? " " : "";
                const nextValue = `${before}${lead}#${after}`;
                const nextCaret = before.length + lead.length + 1;
                setShowTags(true);
                setContent(nextValue);
                setCursorPos(nextCaret);
                requestAnimationFrame(() => {
                  const el = textareaRef.current;
                  if (el) {
                    el.focus();
                    el.setSelectionRange(nextCaret, nextCaret);
                  }
                });
              } else {
                setShowTags((v) => !v);
              }
            }}
          >
            <Hash className="size-3.5" />
            标签
          </Button>
        </div>

        <div className="flex items-center gap-2">
          {onCancel ? (
            <Button type="button" size="sm" variant="outline" onClick={onCancel}>
              取消
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="accent"
            loading={submitting}
            disabled={!content.trim() || uploading}
            onClick={() => void submit()}
            className={cn(submitting && "opacity-80")}
          >
            <Send className="size-3.5" />
            {submitLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
