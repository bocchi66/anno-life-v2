"use client";

import React, { createContext, memo, useContext, useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  escapeIntrawordAsterisks,
  remarkSoftBreaks,
  splitTextWithTags,
} from "@/lib/memo-tags";
import { cn } from "@/lib/utils";

const REMARK_PLUGINS: React.ComponentProps<typeof ReactMarkdown>["remarkPlugins"] = [
  [remarkGfm, { singleTilde: false }],
  remarkSoftBreaks,
];

interface MemoTagRenderCtx {
  activeTag?: string;
  onTagClick?: (tag: string) => void;
}

const TagRenderContext = createContext<MemoTagRenderCtx>({});
const SKIP_TAGS = new Set(["code", "pre", "a", "h1", "h2", "h3", "h4", "h5", "h6"]);

function InlineTagPill({
  tag,
  activeTag,
  onTagClick,
}: {
  tag: string;
  activeTag?: string;
  onTagClick?: (tag: string) => void;
}) {
  const isActive = Boolean(
    activeTag && (activeTag === tag || tag.startsWith(`${activeTag}/`)),
  );
  const pillClass = cn(
    "inline-flex items-baseline rounded-md border px-1.5 py-[1px] align-baseline text-[0.87em] font-medium leading-[1.35] transition-colors",
    isActive
      ? "border-[color-mix(in_srgb,var(--section)_55%,transparent)] bg-[color-mix(in_srgb,var(--section)_20%,transparent)] text-[var(--section)] ring-1 ring-[color-mix(in_srgb,var(--section)_35%,transparent)]"
      : "border-[color-mix(in_srgb,var(--section)_24%,transparent)] bg-[color-mix(in_srgb,var(--section)_11%,transparent)] text-[var(--section)] hover:border-[color-mix(in_srgb,var(--section)_45%,transparent)] hover:bg-[color-mix(in_srgb,var(--section)_18%,transparent)]",
  );

  const label = (
    <>
      <span className="mr-0.5 select-none opacity-65">#</span>
      <span>{tag}</span>
    </>
  );

  if (!onTagClick) {
    return <span className={pillClass}>{label}</span>;
  }

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onTagClick(tag);
      }}
      title={`筛选 #${tag}`}
      className={cn(pillClass, "cursor-pointer")}
    >
      {label}
    </button>
  );
}

function transformChildren(
  children: React.ReactNode,
  activeTag?: string,
  onTagClick?: (tag: string) => void,
  pathPrefix = "n",
): React.ReactNode {
  return React.Children.map(children, (child, index) => {
    const keyBase = `${pathPrefix}-${index}`;
    if (typeof child === "string") {
      const tokens = splitTextWithTags(child);
      if (tokens.length === 1 && tokens[0]?.type === "text") {
        return child;
      }
      return tokens.map((token, tIdx) =>
        token.type === "tag" ? (
          <InlineTagPill
            key={`${keyBase}-t-${tIdx}`}
            tag={token.value}
            activeTag={activeTag}
            onTagClick={onTagClick}
          />
        ) : (
          <React.Fragment key={`${keyBase}-s-${tIdx}`}>{token.value}</React.Fragment>
        ),
      );
    }

    if (React.isValidElement<{ children?: React.ReactNode }>(child)) {
      if (typeof child.type === "string" && SKIP_TAGS.has(child.type)) {
        return child;
      }
      if (child.props.children !== undefined) {
        return React.cloneElement(child, {
          children: transformChildren(child.props.children, activeTag, onTagClick, keyBase),
        });
      }
    }

    return child;
  });
}

function useTaggedChildren(children: React.ReactNode, tagPrefix: string) {
  const { activeTag, onTagClick } = useContext(TagRenderContext);
  return transformChildren(children, activeTag, onTagClick, tagPrefix);
}

const MARKDOWN_COMPONENTS: Components = {
  p: ({ children, node: _n, ...props }) => <p {...props}>{useTaggedChildren(children, "p")}</p>,
  li: ({ children, node: _n, ...props }) => <li {...props}>{useTaggedChildren(children, "li")}</li>,
  blockquote: ({ children, node: _n, ...props }) => (
    <blockquote {...props}>{useTaggedChildren(children, "bq")}</blockquote>
  ),
  td: ({ children, node: _n, ...props }) => <td {...props}>{useTaggedChildren(children, "td")}</td>,
  th: ({ children, node: _n, ...props }) => <th {...props}>{useTaggedChildren(children, "th")}</th>,
  strong: ({ children, node: _n, ...props }) => (
    <strong {...props}>{useTaggedChildren(children, "st")}</strong>
  ),
  em: ({ children, node: _n, ...props }) => <em {...props}>{useTaggedChildren(children, "em")}</em>,
  del: ({ children, node: _n, ...props }) => <del {...props}>{useTaggedChildren(children, "del")}</del>,
};

export const MemoMarkdown = memo(function MemoMarkdown({
  content,
  activeTag,
  onTagClick,
  compact = false,
  className,
}: {
  content: string;
  activeTag?: string;
  onTagClick?: (tag: string) => void;
  compact?: boolean;
  className?: string;
}) {
  const ctxValue = useMemo(() => ({ activeTag, onTagClick }), [activeTag, onTagClick]);
  const normalizedContent = useMemo(() => escapeIntrawordAsterisks(content), [content]);
  return (
    <TagRenderContext.Provider value={ctxValue}>
      <div
        className={cn(
          "markdown break-words",
          compact &&
            "line-clamp-3 text-sm leading-relaxed [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
          className,
        )}
      >
        <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={MARKDOWN_COMPONENTS}>
          {normalizedContent}
        </ReactMarkdown>
      </div>
    </TagRenderContext.Provider>
  );
});
