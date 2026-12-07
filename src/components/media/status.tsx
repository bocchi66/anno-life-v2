"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { sectionOf, statusLabel, statusTone } from "@/lib/media";
import { cn } from "@/lib/utils";
import type { EntryStatus, MediaType } from "@/db/schema";

export function StatusBadge({
  type,
  status,
  className,
}: {
  type: MediaType;
  status: EntryStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-normal backdrop-blur",
        statusTone(status),
        className,
      )}
    >
      <span className="size-1 rounded-full bg-current opacity-80" />
      {statusLabel(type, status)}
    </span>
  );
}

export function StatusSelect({
  entryId,
  type,
  status,
  className,
  compact = false,
  onImage = false,
}: {
  entryId: string;
  type: MediaType;
  status: EntryStatus;
  className?: string;
  compact?: boolean;
  /** Stronger, blurred background for pills placed on top of cover art. */
  onImage?: boolean;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState<EntryStatus>(status);
  const [busy, setBusy] = useState(false);
  const section = sectionOf(type);

  async function change(next: EntryStatus) {
    const previous = current;
    setCurrent(next);
    setBusy(true);
    try {
      await apiFetch(`/api/entries/${entryId}`, { method: "PATCH", ...jsonBody({ status: next }) });
      toast.success(`状态已更新为「${statusLabel(type, next)}」`);
      router.refresh();
    } catch (error) {
      setCurrent(previous);
      toast.error(error instanceof Error ? error.message : "更新失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={busy}>
        <button
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
            statusTone(current),
            compact && "px-2 py-0.5",
            onImage &&
              "border-black/10 bg-surface/90 shadow-sm shadow-black/30 backdrop-blur-md dark:border-white/15 dark:bg-surface/90",
            className,
          )}
          data-section={section.key}
        >
          <span className="size-1.5 rounded-full bg-current opacity-80" />
          {statusLabel(type, current)}
          <ChevronDown className="size-3 opacity-60" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {section.statuses.map((option) => (
          <DropdownMenuItem key={option} onSelect={() => change(option)} className="justify-between">
            <span className="flex items-center gap-2">
              <span className={cn("size-1.5 rounded-full", option === current ? "bg-current" : "bg-muted/40")} />
              {section.statusLabels[option]}
            </span>
            {option === current ? <Check className="size-3.5" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
