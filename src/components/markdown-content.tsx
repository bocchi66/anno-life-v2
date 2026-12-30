"use client";

import { useMemo, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { remarkSoftBreaks } from "@/lib/memo-tags";
import { cn } from "@/lib/utils";

const REMARK_PLUGINS = [remarkGfm, remarkSoftBreaks];

export function MarkdownContent({
  content,
  compact = false,
  disableLinks = false,
  headingIdPrefix,
  className,
}: {
  content: string;
  compact?: boolean;
  disableLinks?: boolean;
  headingIdPrefix?: string;
  className?: string;
}) {
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const components = useMemo<Components>(() => {
    const map: Components = {
      img: ({ src, alt }) => {
        if (compact) {
          return (
            <span className="mx-0.5 inline-flex items-center rounded border border-line bg-surface-2/60 px-1.5 py-px text-[11px] font-normal text-muted">
              [图片]
            </span>
          );
        }
        const safeSrc = typeof src === "string" ? src : "";
        if (!safeSrc) return null;
        return (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxSrc(safeSrc);
            }}
            className="my-2 block max-w-full cursor-zoom-in overflow-hidden rounded-xl border border-line bg-surface-2/40 text-left transition-opacity hover:opacity-95"
            aria-label={alt ? `放大查看图片：${alt}` : "放大查看图片"}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={safeSrc}
              alt={alt ?? "Markdown 图片"}
              loading="lazy"
              decoding="async"
              className="max-h-[420px] max-w-full object-contain"
            />
          </button>
        );
      },
    };

    if (headingIdPrefix) {
      map.h1 = ({ children, node, className: hClass, ...props }) => {
        const line = node?.position?.start?.line;
        return (
          <h1
            id={line ? `${headingIdPrefix}-L${line}` : undefined}
            className={cn("scroll-mt-4", hClass)}
            {...props}
          >
            {children}
          </h1>
        );
      };
      map.h2 = ({ children, node, className: hClass, ...props }) => {
        const line = node?.position?.start?.line;
        return (
          <h2
            id={line ? `${headingIdPrefix}-L${line}` : undefined}
            className={cn("scroll-mt-4", hClass)}
            {...props}
          >
            {children}
          </h2>
        );
      };
      map.h3 = ({ children, node, className: hClass, ...props }) => {
        const line = node?.position?.start?.line;
        return (
          <h3
            id={line ? `${headingIdPrefix}-L${line}` : undefined}
            className={cn("scroll-mt-4", hClass)}
            {...props}
          >
            {children}
          </h3>
        );
      };
    }

    if (disableLinks) {
      map.a = ({ children }) => <span className="underline decoration-dotted">{children}</span>;
    }
    return map;
  }, [compact, disableLinks, headingIdPrefix]);

  if (!content.trim()) return null;

  return (
    <>
      <div
        className={cn(
          "break-words [&_a]:text-[var(--accent)] [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-line-strong [&_blockquote]:pl-3 [&_blockquote]:text-muted [&_code]:rounded [&_code]:bg-surface-2 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.86em] [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_input[type=checkbox]]:mr-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-line [&_pre]:bg-surface-2/80 [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_ul]:list-disc [&_ul]:pl-5",
          compact
            ? "line-clamp-3 space-y-1 text-xs leading-relaxed text-muted [&_blockquote]:my-1 [&_h1]:text-xs [&_h2]:text-xs [&_h3]:text-xs [&_p]:my-0"
            : "space-y-2 text-sm leading-relaxed text-ink [&_h1]:text-lg [&_h2]:text-base [&_h3]:text-sm",
          className,
        )}
      >
        <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={components}>
          {content}
        </ReactMarkdown>
      </div>

      {!compact ? (
        <Dialog
          open={Boolean(lightboxSrc)}
          onOpenChange={(open) => {
            if (!open) setLightboxSrc(null);
          }}
        >
          <DialogContent className="max-w-4xl p-3" accessibilityTitle="图片预览">
            {lightboxSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={lightboxSrc}
                alt="图片预览"
                decoding="async"
                className="max-h-[80vh] w-full rounded-xl object-contain"
              />
            ) : null}
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
