export type DocFormatCommand =
  | "h1"
  | "h2"
  | "h3"
  | "bold"
  | "italic"
  | "strike"
  | "inlineCode"
  | "codeBlock"
  | "quote"
  | "callout"
  | "ul"
  | "ol"
  | "todo"
  | "table"
  | "hr"
  | "link";

export interface EditorEditResult {
  nextValue: string;
  selectionStart: number;
  selectionEnd: number;
}

export interface MarkdownHeading {
  lineNumber: number;
  level: 1 | 2 | 3;
  text: string;
  charOffset: number;
}

export interface DocumentStats {
  words: number;
  chars: number;
  lines: number;
  readingMinutes: number;
}

export interface DocTemplateItem {
  id: string;
  label: string;
  desc: string;
  defaultTitle: string;
  content: string;
}

export interface DocSlashCommandItem {
  id: DocFormatCommand | "image";
  label: string;
  desc: string;
  keywords: readonly string[];
}

export function normalizeDocTag(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, "")
    .replace(/\s+/g, "-")
    .slice(0, 24);
}

function clampSelection(value: string, start: number, end: number): [number, number] {
  const s = Math.max(0, Math.min(value.length, start));
  const e = Math.max(s, Math.min(value.length, end));
  return [s, e];
}

function currentLineBounds(value: string, pos: number): { lineStart: number; lineEnd: number } {
  const prevNl = value.lastIndexOf("\n", Math.max(0, pos - 1));
  const lineStart = prevNl === -1 ? 0 : prevNl + 1;
  const nextNl = value.indexOf("\n", pos);
  const lineEnd = nextNl === -1 ? value.length : nextNl;
  return { lineStart, lineEnd };
}

function selectedLineBlockBounds(
  value: string,
  start: number,
  end: number,
): { blockStart: number; blockEnd: number } {
  const prevNl = value.lastIndexOf("\n", Math.max(0, start - 1));
  const blockStart = prevNl === -1 ? 0 : prevNl + 1;
  // If selection ends exactly at line start after start, back up before that newline
  const effectiveEnd = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const nextNl = value.indexOf("\n", effectiveEnd);
  const blockEnd = nextNl === -1 ? value.length : nextNl;
  return { blockStart, blockEnd };
}

function wrapInline(
  value: string,
  start: number,
  end: number,
  prefix: string,
  suffix: string,
  placeholder: string,
): EditorEditResult {
  const selected = value.slice(start, end);
  if (
    selected &&
    value.slice(Math.max(0, start - prefix.length), start) === prefix &&
    value.slice(end, end + suffix.length) === suffix
  ) {
    // Unwrap if already wrapped with exact delimiters
    const nextValue =
      value.slice(0, start - prefix.length) +
      selected +
      value.slice(end + suffix.length);
    return {
      nextValue,
      selectionStart: start - prefix.length,
      selectionEnd: end - prefix.length,
    };
  }
  const inner = selected || placeholder;
  const nextValue = `${value.slice(0, start)}${prefix}${inner}${suffix}${value.slice(end)}`;
  return {
    nextValue,
    selectionStart: start + prefix.length,
    selectionEnd: start + prefix.length + inner.length,
  };
}

function applyHeading(
  value: string,
  start: number,
  end: number,
  level: 1 | 2 | 3,
): EditorEditResult {
  const { lineStart, lineEnd } = currentLineBounds(value, start);
  const line = value.slice(lineStart, lineEnd);
  const targetPrefix = `${"#".repeat(level)} `;
  const match = /^(#{1,6})\s+(.*)$/.exec(line);

  let nextLine: string;
  if (match) {
    if (match[1]!.length === level) {
      nextLine = match[2] ?? "";
    } else {
      nextLine = `${targetPrefix}${match[2] ?? ""}`;
    }
  } else {
    nextLine = `${targetPrefix}${line || `标题 ${level}`}`;
  }

  const nextValue = `${value.slice(0, lineStart)}${nextLine}${value.slice(lineEnd)}`;
  if (!match && !line) {
    return {
      nextValue,
      selectionStart: lineStart + targetPrefix.length,
      selectionEnd: lineStart + nextLine.length,
    };
  }
  const delta = nextLine.length - line.length;
  const nextPos = Math.max(lineStart, Math.min(lineStart + nextLine.length, end + delta));
  return { nextValue, selectionStart: nextPos, selectionEnd: nextPos };
}

function applyLinePrefixes(
  value: string,
  start: number,
  end: number,
  kind: "ul" | "ol" | "todo" | "quote",
): EditorEditResult {
  const { blockStart, blockEnd } = selectedLineBlockBounds(value, start, end);
  const block = value.slice(blockStart, blockEnd);
  const lines = block.split("\n");

  const nextLines = lines.map((line, index) => {
    if (kind === "ul") {
      if (/^\s*[-*]\s+/.test(line) && !/^\s*[-*]\s+\[[ xX]\]\s+/.test(line)) {
        return line.replace(/^(\s*)[-*]\s+/, "$1");
      }
      const stripped = line.replace(/^(\s*)(?:[-*]\s+\[[ xX]\]\s+|[-*]\s+|\d+\.\s+|>\s+)/, "$1");
      return `- ${stripped}`;
    }
    if (kind === "todo") {
      if (/^\s*[-*]\s+\[[ xX]\]\s+/.test(line)) {
        return line.replace(/^(\s*)[-*]\s+\[[ xX]\]\s+/, "$1");
      }
      const stripped = line.replace(/^(\s*)(?:[-*]\s+|\d+\.\s+|>\s+)/, "$1");
      return `- [ ] ${stripped}`;
    }
    if (kind === "quote") {
      if (/^\s*>\s+/.test(line)) {
        return line.replace(/^(\s*)>\s+/, "$1");
      }
      return `> ${line}`;
    }
    // ol
    if (/^\s*\d+\.\s+/.test(line)) {
      return line.replace(/^(\s*)\d+\.\s+/, "$1");
    }
    const stripped = line.replace(/^(\s*)(?:[-*]\s+\[[ xX]\]\s+|[-*]\s+|>\s+)/, "$1");
    return `${index + 1}. ${stripped}`;
  });

  const nextBlock = nextLines.join("\n");
  const nextValue = `${value.slice(0, blockStart)}${nextBlock}${value.slice(blockEnd)}`;
  if (lines.length === 1) {
    const caret = blockStart + nextBlock.length;
    return { nextValue, selectionStart: caret, selectionEnd: caret };
  }
  return {
    nextValue,
    selectionStart: blockStart,
    selectionEnd: blockStart + nextBlock.length,
  };
}

function insertBlock(
  value: string,
  start: number,
  end: number,
  blockText: string,
  selectFromOffset?: number,
  selectToOffset?: number,
): EditorEditResult {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const lead = before.length > 0 && !before.endsWith("\n") ? "\n" : "";
  const trail = after.length > 0 && !after.startsWith("\n") ? "\n" : "";
  const inserted = `${lead}${blockText}${trail}`;
  const nextValue = `${before}${inserted}${after}`;
  const base = before.length + lead.length;
  return {
    nextValue,
    selectionStart: base + (selectFromOffset ?? blockText.length),
    selectionEnd: base + (selectToOffset ?? blockText.length),
  };
}

export function applyMarkdownCommand(
  value: string,
  rawStart: number,
  rawEnd: number,
  command: DocFormatCommand,
): EditorEditResult {
  const [start, end] = clampSelection(value, rawStart, rawEnd);

  switch (command) {
    case "h1":
      return applyHeading(value, start, end, 1);
    case "h2":
      return applyHeading(value, start, end, 2);
    case "h3":
      return applyHeading(value, start, end, 3);
    case "bold":
      return wrapInline(value, start, end, "**", "**", "重点内容");
    case "italic":
      return wrapInline(value, start, end, "*", "*", "斜体文本");
    case "strike":
      return wrapInline(value, start, end, "~~", "~~", "已划掉内容");
    case "inlineCode":
      return wrapInline(value, start, end, "`", "`", "code");
    case "codeBlock": {
      const selected = value.slice(start, end) || "// 在此输入代码";
      const block = `\`\`\`ts\n${selected}\n\`\`\``;
      return insertBlock(value, start, end, block, 6, 6 + selected.length);
    }
    case "quote":
      return applyLinePrefixes(value, start, end, "quote");
    case "callout": {
      const selected = value.slice(start, end) || "核心提示或补充说明…";
      const prefix = "> **提示**：";
      const block = `${prefix}${selected}`;
      return insertBlock(value, start, end, block, prefix.length, prefix.length + selected.length);
    }
    case "ul":
      return applyLinePrefixes(value, start, end, "ul");
    case "ol":
      return applyLinePrefixes(value, start, end, "ol");
    case "todo":
      return applyLinePrefixes(value, start, end, "todo");
    case "table": {
      const tbl = "| 列 A | 列 B | 列 C |\n| --- | --- | --- |\n| 内容 1 | 内容 2 | 内容 3 |";
      return insertBlock(value, start, end, tbl, 2, 5);
    }
    case "hr":
      return insertBlock(value, start, end, "\n---\n", 5, 5);
    case "link": {
      const selected = value.slice(start, end);
      const label = selected || "链接文字";
      const md = `[${label}](https://)`;
      const nextValue = `${value.slice(0, start)}${md}${value.slice(end)}`;
      const urlStart = start + label.length + 3;
      return {
        nextValue,
        selectionStart: urlStart,
        selectionEnd: urlStart + 8,
      };
    }
  }
}

export function handleSmartEnter(
  value: string,
  rawStart: number,
  rawEnd: number,
): EditorEditResult | null {
  if (rawStart !== rawEnd) return null;
  const pos = Math.max(0, Math.min(value.length, rawStart));
  const { lineStart, lineEnd } = currentLineBounds(value, pos);
  if (pos < lineStart || pos > lineEnd) return null;

  const beforeCaret = value.slice(lineStart, pos);

  // Todo list: `- [ ] item` or `* [x] item`
  const todoMatch = /^(\s*)([-*])\s+\[[ xX]\]\s+(.*)$/.exec(beforeCaret);
  if (todoMatch) {
    const [, indent, bullet, body] = todoMatch;
    if (!body?.trim() && pos === lineEnd) {
      const nextValue = `${value.slice(0, lineStart)}${value.slice(lineEnd)}`;
      return { nextValue, selectionStart: lineStart, selectionEnd: lineStart };
    }
    const insertion = `\n${indent}${bullet} [ ] `;
    const nextValue = `${value.slice(0, pos)}${insertion}${value.slice(pos)}`;
    const caret = pos + insertion.length;
    return { nextValue, selectionStart: caret, selectionEnd: caret };
  }

  // Ordered list: `1. item`
  const olMatch = /^(\s*)(\d+)\.\s+(.*)$/.exec(beforeCaret);
  if (olMatch) {
    const [, indent, numStr, body] = olMatch;
    if (!body?.trim() && pos === lineEnd) {
      const nextValue = `${value.slice(0, lineStart)}${value.slice(lineEnd)}`;
      return { nextValue, selectionStart: lineStart, selectionEnd: lineStart };
    }
    const nextNum = Number(numStr) + 1;
    const insertion = `\n${indent}${nextNum}. `;
    const nextValue = `${value.slice(0, pos)}${insertion}${value.slice(pos)}`;
    const caret = pos + insertion.length;
    return { nextValue, selectionStart: caret, selectionEnd: caret };
  }

  // Unordered list: `- item` or `* item`
  const ulMatch = /^(\s*)([-*])\s+(.*)$/.exec(beforeCaret);
  if (ulMatch) {
    const [, indent, bullet, body] = ulMatch;
    if (!body?.trim() && pos === lineEnd) {
      const nextValue = `${value.slice(0, lineStart)}${value.slice(lineEnd)}`;
      return { nextValue, selectionStart: lineStart, selectionEnd: lineStart };
    }
    const insertion = `\n${indent}${bullet} `;
    const nextValue = `${value.slice(0, pos)}${insertion}${value.slice(pos)}`;
    const caret = pos + insertion.length;
    return { nextValue, selectionStart: caret, selectionEnd: caret };
  }

  // Blockquote: `> text`
  const quoteMatch = /^(\s*)>\s+(.*)$/.exec(beforeCaret);
  if (quoteMatch) {
    const [, indent, body] = quoteMatch;
    if (!body?.trim() && pos === lineEnd) {
      const nextValue = `${value.slice(0, lineStart)}${value.slice(lineEnd)}`;
      return { nextValue, selectionStart: lineStart, selectionEnd: lineStart };
    }
    const insertion = `\n${indent}> `;
    const nextValue = `${value.slice(0, pos)}${insertion}${value.slice(pos)}`;
    const caret = pos + insertion.length;
    return { nextValue, selectionStart: caret, selectionEnd: caret };
  }

  return null;
}

export function handleSmartTab(
  value: string,
  rawStart: number,
  rawEnd: number,
  shiftKey: boolean,
): EditorEditResult {
  const [start, end] = clampSelection(value, rawStart, rawEnd);
  if (start === end && !shiftKey) {
    const nextValue = `${value.slice(0, start)}  ${value.slice(end)}`;
    return {
      nextValue,
      selectionStart: start + 2,
      selectionEnd: start + 2,
    };
  }

  const { blockStart, blockEnd } = selectedLineBlockBounds(value, start, end);
  const block = value.slice(blockStart, blockEnd);
  const lines = block.split("\n");

  let firstLineDelta = 0;
  let totalDelta = 0;

  const nextLines = lines.map((line, index) => {
    if (!shiftKey) {
      const next = `  ${line}`;
      if (index === 0) firstLineDelta = 2;
      totalDelta += 2;
      return next;
    }
    const match = /^( {1,2}|\t)/.exec(line);
    if (!match) return line;
    const removedLen = match[0].length;
    if (index === 0) firstLineDelta = -removedLen;
    totalDelta -= removedLen;
    return line.slice(removedLen);
  });

  const nextBlock = nextLines.join("\n");
  const nextValue = `${value.slice(0, blockStart)}${nextBlock}${value.slice(blockEnd)}`;
  return {
    nextValue,
    selectionStart: Math.max(blockStart, start + firstLineDelta),
    selectionEnd: Math.max(blockStart, end + totalDelta),
  };
}

export function extractMarkdownHeadings(content: string): MarkdownHeading[] {
  const lines = content.split(/\r?\n/);
  const headings: MarkdownHeading[] = [];
  let inFence = false;
  let fenceMarker = "";
  let offset = 0;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const rawLine = lines[idx] ?? "";
    const trimmed = rawLine.trim();
    const fenceMatch = /^(```+|~~~+)/.exec(trimmed);
    if (fenceMatch) {
      const markerChar = fenceMatch[1]![0]!;
      if (!inFence) {
        inFence = true;
        fenceMarker = markerChar;
      } else if (fenceMarker === markerChar) {
        inFence = false;
        fenceMarker = "";
      }
    } else if (!inFence) {
      const headingMatch = /^(#{1,3})\s+(.+?)\s*#*\s*$/.exec(rawLine);
      if (headingMatch) {
        const level = headingMatch[1]!.length as 1 | 2 | 3;
        const text = headingMatch[2]!.trim();
        if (text) {
          headings.push({
            lineNumber: idx + 1,
            level,
            text,
            charOffset: offset,
          });
        }
      }
    }
    offset += rawLine.length + 1;
  }

  return headings;
}

export function computeDocumentStats(content: string): DocumentStats {
  const normalized = content.replace(/\r\n/g, "\n");
  const trimmed = normalized.trim();
  if (!trimmed) {
    return { words: 0, chars: 0, lines: 1, readingMinutes: 0 };
  }

  const cjkMatches = normalized.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;
  const nonCjkText = normalized.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, " ");
  const latinWords = nonCjkText.trim()
    ? nonCjkText.trim().split(/\s+/).filter(Boolean).length
    : 0;
  const words = cjkCount + latinWords;
  const chars = normalized.replace(/\s/g, "").length;
  const lines = normalized.split("\n").length;
  const readingMinutes = words > 0 ? Math.max(1, Math.ceil(words / 300)) : 0;

  return { words, chars, lines, readingMinutes };
}

export const DOC_TEMPLATES: ReadonlyArray<DocTemplateItem> = [
  {
    id: "blank",
    label: "空白文档",
    desc: "从干净的标题与正文开始撰写",
    defaultTitle: "新建长文档",
    content: "# 新建长文档\n\n开始撰写…",
  },
  {
    id: "meeting",
    label: "会议 / 对齐纪要",
    desc: "议题背景、核心结论与下一步行动清单",
    defaultTitle: "会议纪要",
    content:
      "## 会议信息\n\n- 日期：\n- 参与人：\n- 主题：\n\n## 核心结论\n\n> 在此记录本次最关键的决定与共识。\n\n## 讨论要点\n\n1. \n2. \n\n## 行动项（Action Items）\n\n- [ ] 待办事项 1\n- [ ] 待办事项 2\n",
  },
  {
    id: "project",
    label: "项目 / 方案设计",
    desc: "目标动机、拆解方案、风险与验收标准",
    defaultTitle: "方案设计",
    content:
      "## 1. 背景与目标\n\n为什么现在做这件事？要解决什么核心问题？\n\n## 2. 方案设计\n\n### 核心思路\n\n-\n\n### 关键节点\n\n| 阶段 | 目标交付物 | 预计节点 |\n| --- | --- | --- |\n| Phase 1 |  |  |\n| Phase 2 |  |  |\n\n## 3. 风险与边界\n\n- \n",
  },
  {
    id: "review",
    label: "复盘反思模板",
    desc: "事实回顾、高光成果、卡点归因与改进行动",
    defaultTitle: "深度复盘",
    content:
      "## 事实回顾\n\n发生了什么？实际结果与预期有哪些差距？\n\n## 做得好的地方\n\n- \n\n## 问题与根因\n\n1. \n\n## 可复用原则与下次改进\n\n- [ ] 具体可落地的调整动作\n",
  },
  {
    id: "reading",
    label: "读书 / 知识卡片",
    desc: "核心观点、原文摘录与个人启发关联",
    defaultTitle: "读书笔记",
    content:
      "## 核心命题\n\n> 用一句话概括全书或本文最打动你的洞见。\n\n## 关键章节摘要\n\n### 章节一\n\n- \n\n## 原文金句\n\n> \n\n## 对我的启发与行动\n\n- \n",
  },
];

export const DOC_SLASH_COMMANDS: ReadonlyArray<DocSlashCommandItem> = [
  { id: "h1", label: "一级标题", desc: "大章节主标题 (# )", keywords: ["h1", "heading1", "biaoti", "标题"] },
  { id: "h2", label: "二级标题", desc: "模块小节标题 (## )", keywords: ["h2", "heading2", "biaoti", "标题"] },
  { id: "h3", label: "三级标题", desc: "细分子标题 (### )", keywords: ["h3", "heading3", "biaoti", "标题"] },
  { id: "todo", label: "待办清单", desc: "可勾选任务列表 (- [ ] )", keywords: ["todo", "task", "check", "daiban", "清单"] },
  { id: "ul", label: "无序列表", desc: "圆点列表项 (- )", keywords: ["ul", "list", "bullet", "liebiao", "列表"] },
  { id: "ol", label: "有序列表", desc: "自动编号列表 (1. )", keywords: ["ol", "number", "ordered", "xuhao", "列表"] },
  { id: "quote", label: "引用块", desc: "段落引用样式 (> )", keywords: ["quote", "blockquote", "yinyong", "引用"] },
  { id: "callout", label: "高亮提示块", desc: "带提示前缀的重点标注", keywords: ["callout", "tip", "note", "tishi", "提示"] },
  { id: "codeBlock", label: "代码块", desc: "多行代码高亮围栏 (```)", keywords: ["code", "fence", "daima", "代码块"] },
  { id: "table", label: "Markdown 表格", desc: "插入 3×3 结构化表格", keywords: ["table", "grid", "biaoge", "表格"] },
  { id: "hr", label: "分割线", desc: "插入水平分隔线 (---)", keywords: ["hr", "divider", "line", "fengexian", "分割"] },
  { id: "image", label: "上传图片", desc: "从本地选择图片并插入光标处", keywords: ["image", "img", "pic", "upload", "tupian", "图片"] },
];
