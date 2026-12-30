"use client";

import {
  Bold,
  Code2,
  FileCode2,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Lightbulb,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  PanelRightClose,
  PanelRightOpen,
  Quote,
  Strikethrough,
  Table2,
} from "lucide-react";
import type { DocFormatCommand } from "@/lib/doc-editor";
import { cn } from "@/lib/utils";

export function DocEditorToolbar({
  mode,
  uploadingImage,
  outlineOpen,
  headingCount,
  focusMode,
  onCommand,
  onPickImage,
  onToggleOutline,
  onToggleFocusMode,
}: {
  mode: "edit" | "split" | "preview";
  uploadingImage: boolean;
  outlineOpen: boolean;
  headingCount: number;
  focusMode: boolean;
  onCommand: (command: DocFormatCommand) => void;
  onPickImage: () => void;
  onToggleOutline: () => void;
  onToggleFocusMode: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2/35 px-3 py-1.5">
      {mode !== "preview" ? (
        <div className="flex flex-wrap items-center gap-0.5 text-muted">
          <ToolbarBtn label="一级标题 (# )" onClick={() => onCommand("h1")}>
            <Heading1 className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn label="二级标题 (## )" onClick={() => onCommand("h2")}>
            <Heading2 className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn label="三级标题 (### )" onClick={() => onCommand("h3")}>
            <Heading3 className="size-3.5" />
          </ToolbarBtn>

          <Divider />

          <ToolbarBtn label="加粗 (⌘/Ctrl+B)" onClick={() => onCommand("bold")}>
            <Bold className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn label="斜体 (⌘/Ctrl+I)" onClick={() => onCommand("italic")}>
            <Italic className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn label="删除线 (~~)" onClick={() => onCommand("strike")}>
            <Strikethrough className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn label="行内代码 (⌘/Ctrl+E)" onClick={() => onCommand("inlineCode")}>
            <Code2 className="size-3.5" />
          </ToolbarBtn>

          <Divider />

          <ToolbarBtn label="无序列表 (- )" onClick={() => onCommand("ul")}>
            <List className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn label="有序列表 (1. )" onClick={() => onCommand("ol")}>
            <ListOrdered className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn label="待办清单 (- [ ])" onClick={() => onCommand("todo")}>
            <ListTodo className="size-3.5" />
          </ToolbarBtn>

          <Divider />

          <ToolbarBtn label="引用块 (> )" onClick={() => onCommand("quote")}>
            <Quote className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn label="高亮提示块" onClick={() => onCommand("callout")}>
            <Lightbulb className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn label="代码块 (```)" onClick={() => onCommand("codeBlock")}>
            <FileCode2 className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn label="Markdown 表格" onClick={() => onCommand("table")}>
            <Table2 className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn label="分割线 (---)" onClick={() => onCommand("hr")}>
            <Minus className="size-3.5" />
          </ToolbarBtn>

          <Divider />

          <ToolbarBtn label="插入链接 (⌘/Ctrl+K)" onClick={() => onCommand("link")}>
            <Link2 className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            label="上传图片 (支持粘贴与拖拽)"
            disabled={uploadingImage}
            onClick={onPickImage}
          >
            {uploadingImage ? (
              <Loader2 className="size-3.5 animate-spin text-[var(--accent)]" />
            ) : (
              <ImagePlus className="size-3.5" />
            )}
          </ToolbarBtn>
        </div>
      ) : (
        <span className="px-1 text-[11px] text-muted">
          阅读模式 · 点击任意图片可放大预览
        </span>
      )}

      <div className="ml-auto flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleOutline}
          aria-pressed={outlineOpen}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs transition-colors",
            outlineOpen
              ? "border-[var(--accent)]/40 bg-[var(--primitive-info-surface)] text-[var(--accent)]"
              : "border-transparent text-muted hover:bg-surface-2 hover:text-ink",
          )}
          title={outlineOpen ? "收起文档大纲" : "展开文档大纲"}
        >
          {outlineOpen ? (
            <PanelRightClose className="size-3.5" />
          ) : (
            <PanelRightOpen className="size-3.5" />
          )}
          <span>大纲</span>
          {headingCount > 0 ? (
            <span className="text-[11px] tabular-nums opacity-75">{headingCount}</span>
          ) : null}
        </button>

        <button
          type="button"
          onClick={onToggleFocusMode}
          aria-pressed={focusMode}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs transition-colors",
            focusMode
              ? "border-[var(--accent)]/40 bg-[var(--primitive-info-surface)] text-[var(--accent)]"
              : "border-transparent text-muted hover:bg-surface-2 hover:text-ink",
          )}
          title={focusMode ? "退出专注写作" : "进入专注写作（收起左侧列表）"}
        >
          {focusMode ? (
            <Minimize2 className="size-3.5" />
          ) : (
            <Maximize2 className="size-3.5" />
          )}
          <span className="hidden sm:inline">{focusMode ? "退出专注" : "专注模式"}</span>
        </button>
      </div>
    </div>
  );
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 h-4 w-px bg-line" />;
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
