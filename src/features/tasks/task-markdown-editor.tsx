"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Bold, Code2, Eye, Heading2, Link2, ListTodo, Pencil, Quote } from "lucide-react";
import { remarkSoftBreaks } from "@/lib/memo-tags";
import { cn } from "@/lib/utils";

const REMARK_PLUGINS = [remarkGfm, remarkSoftBreaks];

export function TaskMarkdownEditor({
  value,
  onChange,
  initialMode = "edit",
  placeholder = "写下待办的详细背景、步骤清单或参考链接（支持 Markdown）…",
  rows = 7,
  minHeightClass = "min-h-[168px]",
}: {
  value: string;
  onChange: (next: string) => void;
  initialMode?: "edit" | "preview";
  placeholder?: string;
  rows?: number;
  minHeightClass?: string;
}) {
  const [mode, setMode] = useState<"edit" | "preview">(initialMode);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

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
          </div>
        ) : (
          <span className="text-[11px] text-muted">点击正文内容可继续编辑</span>
        )}
      </div>

      {mode === "edit" ? (
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          rows={rows}
          className={cn(
            "w-full resize-y rounded-xl border border-line bg-surface-2/35 px-3.5 py-3 text-sm leading-relaxed text-ink outline-none transition-colors placeholder:text-muted/65 focus:border-line-strong focus:bg-surface",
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
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setMode("edit");
            }
          }}
          className="min-h-[140px] cursor-text rounded-xl border border-transparent px-1 py-1 text-sm leading-relaxed text-ink transition-colors hover:border-line hover:bg-surface-2/25"
        >
          {value.trim() ? (
            <div className="space-y-2.5 [&_a]:text-[var(--accent)] [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-line-strong [&_blockquote]:pl-3 [&_blockquote]:text-muted [&_code]:rounded [&_code]:bg-surface-2 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.86em] [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-semibold [&_input[type=checkbox]]:mr-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-line [&_pre]:bg-surface-2/80 [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_ul]:list-disc [&_ul]:pl-5">
              <ReactMarkdown remarkPlugins={REMARK_PLUGINS}>{value}</ReactMarkdown>
            </div>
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
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="grid size-7 place-items-center rounded-md transition-colors hover:bg-surface-2 hover:text-ink"
    >
      {children}
    </button>
  );
}
