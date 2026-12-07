"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { cn, clamp } from "@/lib/utils";

export function Rating({
  value,
  size = 12,
  showValue = false,
  className,
}: {
  value?: string | number | null;
  size?: number;
  showValue?: boolean;
  className?: string;
}) {
  const rating = value === null || value === undefined || value === "" ? 0 : Number(value);
  const stars = clamp(rating, 0, 10) / 2;

  return (
    <span className={cn("inline-flex items-center gap-1", className)} aria-label={`评分 ${rating}`}>
      <span className="inline-flex items-center gap-0.5">
        {[0, 1, 2, 3, 4].map((index) => {
          const fill = clamp(stars - index, 0, 1);
          return (
            <span key={index} className="relative inline-block" style={{ width: size, height: size }}>
              <Star
                size={size}
                strokeWidth={1.5}
                className="absolute inset-0 text-muted/45"
                aria-hidden
              />
              <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <Star size={size} strokeWidth={1.5} className="text-[var(--accent)]" fill="currentColor" aria-hidden />
              </span>
            </span>
          );
        })}
      </span>
      {showValue && rating > 0 ? (
        <span className="font-mono text-[11px] tabular-nums text-muted">{rating.toFixed(1)}</span>
      ) : null}
    </span>
  );
}

export function RatingInput({
  value,
  onChange,
  size = 22,
}: {
  value?: string | number | null;
  onChange: (value: number | null) => void;
  size?: number;
}) {
  const rating = value === null || value === undefined || value === "" ? 0 : Number(value);
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? rating;

  return (
    <div className="inline-flex items-center gap-2">
      <div className="inline-flex items-center gap-0.5" onMouseLeave={() => setHover(null)}>
        {[0, 1, 2, 3, 4].map((index) => {
          const fill = clamp(shown / 2 - index, 0, 1);
          return (
            <span key={index} className="relative inline-block" style={{ width: size, height: size }}>
              <Star size={size} strokeWidth={1.3} className="absolute inset-0 text-muted/45" />
              <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <Star
                  size={size}
                  strokeWidth={1.3}
                  className="text-[var(--accent)]"
                  fill="currentColor"
                />
              </span>
              <button
                type="button"
                aria-label={`评分 ${index + 0.5} 星`}
                className="absolute inset-y-0 left-0 w-1/2"
                onMouseEnter={() => setHover(index * 2 + 1)}
                onClick={() => onChange(index * 2 + 1 === rating ? null : index * 2 + 1)}
              />
              <button
                type="button"
                aria-label={`评分 ${index + 1} 星`}
                className="absolute inset-y-0 right-0 w-1/2"
                onMouseEnter={() => setHover(index * 2 + 2)}
                onClick={() => onChange(index * 2 + 2 === rating ? null : index * 2 + 2)}
              />
            </span>
          );
        })}
      </div>
      <span className="w-9 font-mono text-xs tabular-nums text-muted">
        {shown > 0 ? shown.toFixed(1) : "—"}
      </span>
    </div>
  );
}
