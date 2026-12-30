"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bold,
  Code2,
  Eye,
  Heading2,
  ImagePlus,
  Link2,
  ListTodo,
  Loader2,
  Pencil,
  Quote,
} from "lucide-react";
import { toast } from "sonner";
import { MarkdownContent } from "@/components/markdown-content";
import {
  extractImageFilesFromDataTransfer,
  insertMarkdownImagesAtCursor,
  uploadMarkdownImages,
} from "@/lib/markdown-images";
import { cn } from "@/lib/utils";

export function TaskMarkdownEditor({
  value,
  onChange,
  initialMode = "edit",
  placeholder = "写下详细背景、步骤清单或参考资料（支持 Markdown、粘贴或拖拽上传图片）…",
  rows = 7,
  minHeightClass = "min-h-[168px]",
  entityType,
  entityId,
}: {
  value: string;
  onChange: (next: string) => void;
  initialMode?: "edit" | "preview";
  placeholder?: string;
  rows?: number;
  minHeightClass?: string;
  entityType?: string;
  entityId?: string;
}) {
  const [mode, setMode] = useState<"edit" | "preview">(initialMode);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  async function handleImageFiles(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return;

    const el = textareaRef.current;
    const selStart = el?.selectionStart ?? value.length;
    const selEnd = el?.selectionEnd ?? value.length;

    setUploading(true);
    try {
      const uploaded = await uploadMarkdownImages(images, entityType, entityId);
      if (uploaded.length === 0) return;
      const { nextValue, nextCursor } = insertMarkdownImagesAtCursor(
        value,
        selStart,
        selEnd,
        uploaded,
      );
      onChange(nextValue);
      toast.success(`已插入 ${uploaded.length} 张图片`);
      window.requestAnimationFrame(() => {
        const target = textareaRef.current;
        if (target) {
          target.focus();
          target.setSelectionRange(nextCursor, nextCursor);
        }
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "图片上传失败");
    } finally {
      setUploading(false);
    }
  }

  function applyFormat(
    kind: "heading" | "bold" | "checklist" | "quote" | "code" | "link",
  ) {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end);

    let replacement = "";
    let nextCursorStart = start;
    let nextCursorEnd = end;

    if (kind === "heading") {
      const text = selected || "小节标题";
      replacement = `## ${text}`;
      nextCursorStart = start + 3;
      nextCursorEnd = start + 3 + text.length;
    } else if (kind === "bold") {
      const text = selected || "重点内容";
      replacement = `**${text}**`;
      nextCursorStart = start + 2;
      nextCursorEnd = start + 2 + text.length;
    } else if (kind === "checklist") {
      const prefix = start > 0 && value[start - 1] !== "\n" ? "\n- [ ] " : "- [ ] ";
      const text = selected || "待执行步骤";
      replacement = `${prefix}${text}`;
      nextCursorStart = start + prefix.length;
      nextCursorEnd = nextCursorStart + text.length;
    } else if (kind === "quote") {
      const prefix = start > 0 && value[start - 1] !== "\n" ? "\n> " : "> ";
      const text = selected || "引用备注";
      replacement = `${prefix}${text}`;
      nextCursorStart = start + prefix.length;
      nextCursorEnd = nextCursorStart + text.length;
    } else if (kind === "code") {
      if (selected.includes("\n")) {
        replacement = `\n\`\`\`\n${selected}\n\`\`\`\n`;
        nextCursorStart = start + 5;
        nextCursorEnd = nextCursorStart + selected.length;
      } else {
        const text = selected || "code";
        replacement = `\`${text}\``;
        nextCursorStart = start + 1;
        nextCursorEnd = start + 1 + text.length;
      }
    } else if (kind === "link") {
      const text = selected || "参考链接";
      replacement = `[${text}](https://)`;
      nextCursorStart = start + text.length + 3;
      nextCursorEnd = start + text.length + 11;
    }

    const updated = `${value.slice(0, start)}${replacement}${value.slice(end)}`;
    onChange(updated);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCursorStart, nextCursorEnd);
    });
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-line bg-surface-2/60 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setMode("edit")}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors",
              mode === "edit" ? "bg-surface font-medium text-ink shadow-xs" : "text-muted hover:text-ink",
            )}
          >
            <Pencil className="size-3" />
            编辑
          </button>
          <button
            type="button"
            onClick={() => setMode("preview")}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors",
              mode === "preview" ? "bg-surface font-medium text-ink shadow-xs" : "text-muted hover:text-ink",
            )}
          >
            <Eye className="size-3" />
            预览
          </button>
        </div>

        {mode === "edit" ? (
          <div className="flex flex-wrap items-center gap-0.5 text-muted">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (files.length > 0) void handleImageFiles(files);
              }}
            />
            <ToolbarBtn label="二级标题" onClick={() => applyFormat("heading")}>
              <Heading2 className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn label="加粗" onClick={() => applyFormat("bold")}>
              <Bold className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn label="待办清单" onClick={() => applyFormat("checklist")}>
              <ListTodo className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn label="引用" onClick={() => applyFormat("quote")}>
              <Quote className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn label="代码" onClick={() => applyFormat("code")}>
              <Code2 className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn label="链接" onClick={() => applyFormat("link")}>
              <Link2 className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label="上传图片"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploading ? (
                <Loader2 className="size-3.5 animate-spin text-[var(--accent)]" />
              ) : (
                <ImagePlus className="size-3.5" />
              )}
            </ToolbarBtn>
          </div>
        ) : (
          <span className="text-[11px] text-muted">点击正文可编辑，点击图片可放大</span>
        )}
      </div>

      {mode === "edit" ? (
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onPaste={(e) => {
            const files = extractImageFilesFromDataTransfer(e.clipboardData);
            if (files.length > 0) {
              e.preventDefault();
              void handleImageFiles(files);
            }
          }}
          onDragOver={(e) => {
            if (Array.from(e.dataTransfer.types ?? []).includes("Files")) {
              e.preventDefault();
              if (!dragOver) setDragOver(true);
            }
          }}
          onDragLeave={() => {
            if (dragOver) setDragOver(false);
          }}
          onDrop={(e) => {
            const files = extractImageFilesFromDataTransfer(e.dataTransfer);
            setDragOver(false);
            if (files.length > 0) {
              e.preventDefault();
              void handleImageFiles(files);
            }
          }}
          placeholder={placeholder}
          rows={rows}
          className={cn(
            "w-full resize-y rounded-xl border bg-surface-2/35 px-3.5 py-3 text-sm leading-relaxed text-ink outline-none transition-colors placeholder:text-muted/65 focus:border-line-strong focus:bg-surface",
            dragOver
              ? "border-dashed border-[var(--accent)] bg-[var(--primitive-info-surface)]/30"
              : "border-line",
            minHeightClass,
          )}
        />
      ) : (
        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            setMode("edit");
            window.setTimeout(() => textareaRef.current?.focus(), 20);
          }}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setMode("edit");
            }
          }}
          className="min-h-[140px] cursor-text rounded-xl border border-transparent px-1 py-1 text-sm leading-relaxed text-ink transition-colors hover:border-line hover:bg-surface-2/25"
        >
          {value.trim() ? (
            <MarkdownContent content={value} />
          ) : (
            <p className="py-4 text-sm text-muted/65">暂无详细内容，点击此处添加 Markdown 说明…</p>
          )}
        </div>
      )}
    </div>
  );
}

function ToolbarBtn({
  label,
  onClick,
  disabled = false,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={label}
      aria-label={label}
      className="grid size-7 place-items-center rounded-md transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-50"
    >
      {children}
    </button>
  );
}
