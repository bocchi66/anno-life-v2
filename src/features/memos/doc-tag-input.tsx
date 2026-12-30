"use client";

import { useMemo, useRef, useState } from "react";
import { Hash, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { normalizeDocTag } from "@/lib/doc-editor";
import { cn } from "@/lib/utils";

const MAX_DOC_TAGS = 30;

export function DocTagInput({
  tags,
  allTagCounts,
  onChange,
}: {
  tags: string[];
  allTagCounts: ReadonlyArray<{ tag: string; count: number }>;
  onChange: (nextTags: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedSet = useMemo(() => new Set(tags), [tags]);

  const suggestions = useMemo(() => {
    const q = normalizeDocTag(draft).toLowerCase();
    return allTagCounts
      .filter((item) => !selectedSet.has(item.tag))
      .filter((item) => !q || item.tag.toLowerCase().includes(q))
      .slice(0, 10);
  }, [allTagCounts, draft, selectedSet]);

  const normalizedDraft = normalizeDocTag(draft);
  const showCreateHint =
    Boolean(normalizedDraft) &&
    !selectedSet.has(normalizedDraft) &&
    !suggestions.some((s) => s.tag === normalizedDraft);

  function addTag(raw: string) {
    const cleaned = normalizeDocTag(raw);
    if (!cleaned) {
      setDraft("");
      return;
    }
    if (selectedSet.has(cleaned)) {
      setDraft("");
      return;
    }
    if (tags.length >= MAX_DOC_TAGS) {
      toast.error(`每篇文档最多添加 ${MAX_DOC_TAGS} 个标签`);
      return;
    }
    onChange([...tags, cleaned]);
    setDraft("");
    setActiveIndex(0);
  }

  function removeTag(target: string) {
    onChange(tags.filter((t) => t !== target));
  }

  return (
    <div className="relative flex flex-wrap items-center gap-1.5 px-4 py-2">
      <span className="inline-flex items-center gap-1 text-xs text-muted">
        <Hash className="size-3.5" />
        <span className="hidden sm:inline">标签</span>
      </span>

      {tags.map((tag) => (
        <span
          key={tag}
          className="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--section)_28%,transparent)] bg-[color-mix(in_srgb,var(--section)_10%,transparent)] px-2.5 py-0.5 text-xs font-medium text-[var(--section)]"
        >
          <span>#{tag}</span>
          <button
            type="button"
            onClick={() => removeTag(tag)}
            aria-label={`移除标签 ${tag}`}
            className="grid size-3.5 place-items-center rounded-full text-[var(--section)]/75 transition-colors hover:bg-[color-mix(in_srgb,var(--section)_18%,transparent)] hover:text-[var(--section)]"
          >
            <X className="size-2.5" />
          </button>
        </span>
      ))}

      <div className="relative min-w-[140px] flex-1">
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onFocus={() => {
            setOpen(true);
            setActiveIndex(0);
          }}
          onBlur={() => {
            window.setTimeout(() => setOpen(false), 120);
          }}
          onChange={(e) => {
            const val = e.target.value;
            if (val.includes(",") || val.includes("，")) {
              const parts = val.split(/[,，]/);
              const finished = parts.slice(0, -1).map((p) => normalizeDocTag(p)).filter(Boolean);
              if (finished.length > 0) {
                const nextSet = new Set(tags);
                for (const t of finished) {
                  if (nextSet.size < MAX_DOC_TAGS) nextSet.add(t);
                }
                onChange([...nextSet]);
              }
              setDraft(parts.at(-1) ?? "");
              setActiveIndex(0);
              return;
            }
            setDraft(val);
            setOpen(true);
            setActiveIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && suggestions.length > 0) {
              e.preventDefault();
              setOpen(true);
              setActiveIndex((prev) => (prev + 1) % suggestions.length);
              return;
            }
            if (e.key === "ArrowUp" && suggestions.length > 0) {
              e.preventDefault();
              setOpen(true);
              setActiveIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
              return;
            }
            if (e.key === "Escape") {
              setOpen(false);
              return;
            }
            if (e.key === "Enter") {
              e.preventDefault();
              if (draft.trim()) {
                addTag(draft);
              } else if (open && suggestions[activeIndex]) {
                addTag(suggestions[activeIndex].tag);
              }
              return;
            }
            if (e.key === "Backspace" && !draft && tags.length > 0) {
              removeTag(tags[tags.length - 1]!);
            }
          }}
          placeholder={tags.length === 0 ? "输入标签名按回车添加，或选择已有标签…" : "添加标签…"}
          className="h-7 w-full bg-transparent text-xs text-ink outline-none placeholder:text-muted/65"
        />

        {open && (suggestions.length > 0 || showCreateHint) ? (
          <div className="material-popover absolute left-0 top-full z-30 mt-1.5 w-64 max-w-[85vw] overflow-hidden rounded-xl border border-line bg-surface p-1.5 shadow-lg">
            {showCreateHint ? (
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  addTag(normalizedDraft);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--accent)] transition-colors hover:bg-surface-2"
              >
                <Plus className="size-3.5 shrink-0" />
                <span className="truncate">创建标签 #{normalizedDraft}</span>
              </button>
            ) : null}

            {suggestions.length > 0 ? (
              <>
                <p className="px-2.5 py-1 text-[11px] text-muted">已有标签（点击复用）</p>
                <div className="max-h-48 overflow-y-auto">
                  {suggestions.map((item, idx) => (
                    <button
                      key={item.tag}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        addTag(item.tag);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                        idx === activeIndex
                          ? "bg-surface-2 font-medium text-ink"
                          : "text-ink-soft hover:bg-surface-2/60",
                      )}
                    >
                      <span className="truncate">#{item.tag}</span>
                      <span className="ml-2 shrink-0 text-[11px] tabular-nums text-muted">
                        {item.count}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
