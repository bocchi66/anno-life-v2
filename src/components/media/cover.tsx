"use client";

import { useState } from "react";
import { imageSrc } from "@/lib/images";
import { cn } from "@/lib/utils";
import { SECTION_ACCENT, TYPE_META } from "@/lib/media";
import type { MediaType } from "@/db/schema";

/**
 * Covers are plain <img> tags on purpose: the browser fetches artwork directly
 * from the source CDN, so the app still renders its cover wall when the server
 * itself has no outbound network. Missing artwork falls back to a typographic
 * plate tinted with the section colour.
 */
export function Cover({
  src,
  sources,
  title,
  type,
  className,
  imageClassName,
  sizes,
  eager,
}: {
  src?: string | null;
  sources?: Array<string | null | undefined>;
  title: string;
  type: MediaType;
  className?: string;
  imageClassName?: string;
  sizes?: string;
  eager?: boolean;
}) {
  const chain = (sources?.filter(Boolean) as string[] | undefined) ?? (src ? [src] : []);
  const [index, setIndex] = useState(0);
  const accent = SECTION_ACCENT[TYPE_META[type].section];
  const current = imageSrc(chain[index]);
  const showImage = Boolean(current) && index < chain.length;

  return (
    <div
      className={cn(
        "cover-sheen relative overflow-hidden rounded-lg bg-surface-2",
        className,
      )}
      style={{
        background: `linear-gradient(150deg, color-mix(in srgb, ${accent} 24%, var(--surface-2)), var(--surface-2) 65%)`,
      }}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={current as string}
          alt={title}
          sizes={sizes}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          onError={() => setIndex((value) => value + 1)}
          className={cn("absolute inset-0 size-full object-cover", imageClassName)}
        />
      ) : (
        <div className="absolute inset-0 flex flex-col justify-between p-3">
          <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-white/45">
            {TYPE_META[type].short}
          </span>
          <span
            className="display text-[clamp(1.5rem,2.6vw,2.4rem)] leading-[0.95] text-white/85"
            style={{ textShadow: "0 2px 20px rgba(0,0,0,0.35)" }}
          >
            {title.slice(0, 24)}
          </span>
          <span className="h-px w-8" style={{ backgroundColor: accent }} />
        </div>
      )}
    </div>
  );
}
