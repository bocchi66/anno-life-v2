"use client";

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { remarkSoftBreaks } from "@/lib/memo-tags";
import { cn } from "@/lib/utils";

const REMARK_PLUGINS = [remarkGfm, remarkSoftBreaks];

const DISABLED_LINK_COMPONENTS: Components = {
  a: ({ children }) => <span className="underline decoration-dotted">{children}</span>,
};

export function MarkdownContent({
  content,
  compact = false,
  disableLinks = false,
  className,
}: {
  content: string;
  compact?: boolean;
  disableLinks?: boolean;
  className?: string;
}) {
  if (!content.trim()) return null;

  return (
    <div
      className={cn(
        "break-words [&_a]:text-[var(--accent)] [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-line-strong [&_blockquote]:pl-3 [&_blockquote]:text-muted [&_code]:rounded [&_code]:bg-surface-2 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.86em] [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_input[type=checkbox]]:mr-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-line [&_pre]:bg-surface-2/80 [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_ul]:list-disc [&_ul]:pl-5",
        compact
          ? "line-clamp-3 space-y-1 text-xs leading-relaxed text-muted [&_blockquote]:my-1 [&_h1]:text-xs [&_h2]:text-xs [&_h3]:text-xs [&_p]:my-0"
          : "space-y-2 text-sm leading-relaxed text-ink [&_h1]:text-lg [&_h2]:text-base [&_h3]:text-sm",
        className,
      )}
    >
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        components={disableLinks ? DISABLED_LINK_COMPONENTS : undefined}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
