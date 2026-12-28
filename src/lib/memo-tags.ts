const BOUNDARY_CHARS = String.raw`\s(（【\[,，;；:：。！？!?.、"'`;
const TAG_BODY = String.raw`[\p{L}\p{N}_][\p{L}\p{N}_/-]{0,48}`;

export const INLINE_TAG_RE = new RegExp(`(^|[${BOUNDARY_CHARS}])#(${TAG_BODY})`, "gu");
const MASK_SPAN_RE = /```[\s\S]*?```|`[^`\n]*`|https?:\/\/[^\s)）>]+/gi;

export type MemoTextToken =
  | { type: "text"; value: string }
  | { type: "tag"; value: string };

export function normalizeTagName(raw: string): string {
  const cleaned = raw.trim().replace(/^#+/, "").replace(/^\/+|\/+$/g, "");
  if (!cleaned || /[\s#]/.test(cleaned)) return "";
  if (cleaned.length > 49) return cleaned.slice(0, 49);
  return cleaned;
}

/**
 * Extract normalized #tags (including #parent/child) from Markdown content,
 * ignoring fenced code blocks, inline code, URL fragments, and `# Heading` lines.
 */
export function extractTagsFromContent(content: string): string[] {
  const cleaned = content.replace(MASK_SPAN_RE, " ");
  const seen = new Set<string>();
  const result: string[] = [];

  for (const match of cleaned.matchAll(INLINE_TAG_RE)) {
    const raw = (match[2] ?? "").replace(/^\/+|\/+$/g, "");
    if (!raw || seen.has(raw)) continue;
    seen.add(raw);
    result.push(raw);
  }
  return result;
}

/**
 * Split a plain text run (inside a Markdown paragraph/list/blockquote/cell) into
 * plain text and inline `#tag` tokens matching `extractTagsFromContent`.
 */
export function splitTextWithTags(text: string): MemoTextToken[] {
  if (!text.includes("#")) return text ? [{ type: "text", value: text }] : [];

  const tokens: MemoTextToken[] = [];
  let cursor = 0;

  INLINE_TAG_RE.lastIndex = 0;
  for (const match of text.matchAll(INLINE_TAG_RE)) {
    const full = match[0];
    const lead = match[1] ?? "";
    const rawTag = match[2] ?? "";
    const norm = rawTag.replace(/^\/+|\/+$/g, "");
    const matchIndex = match.index ?? 0;

    if (!norm) continue;

    const tagStart = matchIndex + lead.length;
    const tagEnd = matchIndex + full.length;

    if (tagStart > cursor) {
      tokens.push({ type: "text", value: text.slice(cursor, tagStart) });
    }
    tokens.push({ type: "tag", value: norm });
    cursor = tagEnd;
  }

  if (cursor < text.length) {
    tokens.push({ type: "text", value: text.slice(cursor) });
  }

  return tokens;
}

function pushTextToken(tokens: MemoTextToken[], value: string) {
  if (!value) return;
  const prev = tokens[tokens.length - 1];
  if (prev && prev.type === "text") {
    prev.value += value;
  } else {
    tokens.push({ type: "text", value });
  }
}

function splitUnmaskedSegmentExact(seg: string, tokens: MemoTextToken[]) {
  if (!seg) return;
  if (!seg.includes("#")) {
    pushTextToken(tokens, seg);
    return;
  }

  let cursor = 0;
  INLINE_TAG_RE.lastIndex = 0;
  for (const match of seg.matchAll(INLINE_TAG_RE)) {
    const full = match[0];
    const lead = match[1] ?? "";
    const rawTag = match[2] ?? "";
    const norm = rawTag.replace(/^\/+|\/+$/g, "");
    const matchIndex = match.index ?? 0;
    const tagStart = matchIndex + lead.length;
    const tagEnd = matchIndex + full.length;

    if (!norm) continue;

    if (tagStart > cursor) {
      pushTextToken(tokens, seg.slice(cursor, tagStart));
    }
    tokens.push({ type: "tag", value: norm });
    if (rawTag.length > norm.length) {
      pushTextToken(tokens, rawTag.slice(norm.length));
    }
    cursor = tagEnd;
  }

  if (cursor < seg.length) {
    pushTextToken(tokens, seg.slice(cursor));
  }
}

/**
 * Lossless tokenizer for the live composer backdrop.
 * Masks fenced code blocks, inline code, and URLs identically to `extractTagsFromContent`
 * and guarantees exact 1:1 character concatenation parity with `content`.
 */
export function splitContentWithTagHighlights(content: string): MemoTextToken[] {
  if (!content) return [];
  if (!content.includes("#")) return [{ type: "text", value: content }];

  const tokens: MemoTextToken[] = [];
  let cursor = 0;
  MASK_SPAN_RE.lastIndex = 0;

  for (const match of content.matchAll(MASK_SPAN_RE)) {
    const idx = match.index ?? 0;
    if (idx > cursor) {
      splitUnmaskedSegmentExact(content.slice(cursor, idx), tokens);
    }
    pushTextToken(tokens, match[0]);
    cursor = idx + match[0].length;
  }

  if (cursor < content.length) {
    splitUnmaskedSegmentExact(content.slice(cursor), tokens);
  }

  return tokens;
}

interface MdastNode {
  type: string;
  value?: string;
  children?: MdastNode[];
}

const SOFT_BREAK_SKIP_TYPES = new Set(["code", "inlineCode", "html", "yaml", "toml"]);

/**
 * Remark plugin that converts single line breaks (`\n`) inside prose into MDAST `break` nodes
 * (`<br />`) while skipping code blocks, inline code, and raw HTML.
 */
export function remarkSoftBreaks() {
  return (tree: { type: string }) => {
    function visit(node: MdastNode) {
      if (!Array.isArray(node.children) || SOFT_BREAK_SKIP_TYPES.has(node.type)) return;

      const nextChildren: MdastNode[] = [];
      let mutated = false;

      for (const child of node.children) {
        if (child.type === "text" && typeof child.value === "string" && /[\r\n]/.test(child.value)) {
          mutated = true;
          const parts = child.value.replace(/\r\n/g, "\n").split("\n");
          for (let i = 0; i < parts.length; i += 1) {
            const part = parts[i] ?? "";
            if (part.length > 0) {
              nextChildren.push({ type: "text", value: part });
            }
            if (i < parts.length - 1) {
              nextChildren.push({ type: "break" });
            }
          }
        } else {
          visit(child);
          nextChildren.push(child);
        }
      }

      if (mutated) {
        node.children = nextChildren;
      }
    }

    visit(tree as MdastNode);
  };
}

const ESCAPE_MASK_RE =
  /```[\s\S]*?```|~~~[\s\S]*?~~~|(`+)[^\n]*?\1|https?:\/\/[^\s)）>]+/gi;
const INTRAWORD_ASTERISK_RE = /(?<=[A-Za-z0-9])(\*+)(?=[A-Za-z0-9])/g;

/**
 * Escape intraword `*` characters between ASCII letters/digits (e.g. passwords/tokens like
 * `vRtdM5F*sfBRS*KJMrzWU%zS` or `2*3*4`) before Markdown rendering, while leaving code spans,
 * fenced code blocks, URLs, and normal Markdown emphasis untouched.
 */
export function escapeIntrawordAsterisks(content: string): string {
  if (!content || !content.includes("*")) return content;

  let result = "";
  let cursor = 0;
  ESCAPE_MASK_RE.lastIndex = 0;

  for (const match of content.matchAll(ESCAPE_MASK_RE)) {
    const idx = match.index ?? 0;
    if (idx > cursor) {
      result += content
        .slice(cursor, idx)
        .replace(INTRAWORD_ASTERISK_RE, (stars) => stars.replace(/\*/g, "\\*"));
    }
    result += match[0];
    cursor = idx + match[0].length;
  }

  if (cursor < content.length) {
    result += content
      .slice(cursor)
      .replace(INTRAWORD_ASTERISK_RE, (stars) => stars.replace(/\*/g, "\\*"));
  }

  return result;
}

/**
 * Replace or remove an inline `#tag` (including nested `#oldTag/...` children) inside
 * Markdown content while preserving fenced code blocks, inline code, and URLs.
 */
export function replaceTagInContent(
  content: string,
  oldTag: string,
  newTag: string | null,
): string {
  const normOld = normalizeTagName(oldTag);
  if (!normOld) return content;

  const normNew = newTag === null ? null : normalizeTagName(newTag);
  if (newTag !== null && !normNew) return content;

  const segments: Array<{ masked: boolean; text: string }> = [];
  let cursor = 0;
  MASK_SPAN_RE.lastIndex = 0;
  for (const match of content.matchAll(MASK_SPAN_RE)) {
    const idx = match.index ?? 0;
    if (idx > cursor) {
      segments.push({ masked: false, text: content.slice(cursor, idx) });
    }
    segments.push({ masked: true, text: match[0] });
    cursor = idx + match[0].length;
  }
  if (cursor < content.length) {
    segments.push({ masked: false, text: content.slice(cursor) });
  }

  const transformed = segments
    .map((seg) => {
      if (seg.masked) return seg.text;

      let out = seg.text.replace(INLINE_TAG_RE, (full, lead: string, rawTag: string) => {
        const cleanTag = rawTag.replace(/^\/+|\/+$/g, "");
        const trailingSlashes = rawTag.slice(cleanTag.length);
        const isExact = cleanTag === normOld;
        const isChild = cleanTag.startsWith(`${normOld}/`);
        if (!isExact && !isChild) return full;

        if (normNew === null) {
          return lead;
        }
        const replaced = isExact
          ? normNew
          : `${normNew}${cleanTag.slice(normOld.length)}`;
        return `${lead}#${replaced}${trailingSlashes}`;
      });

      if (normNew === null) {
        out = out.replace(/ {2,}/g, " ");
      }
      return out;
    })
    .join("");

  if (normNew === null) {
    let inFence = false;
    return transformed
      .split("\n")
      .map((line) => {
        if (/^\s*```/.test(line)) {
          inFence = !inFence;
          return line;
        }
        return inFence ? line : line.replace(/[ \t]+$/g, "");
      })
      .join("\n")
      .trim();
  }

  return transformed.trim();
}
