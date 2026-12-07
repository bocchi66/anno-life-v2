"use client";

import * as React from "react";
import { Dialog as RadixDialog } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export const Dialog = RadixDialog.Root;
export const DialogTrigger = RadixDialog.Trigger;
export const DialogClose = RadixDialog.Close;

export function DialogContent({
  className,
  children,
  title,
  description,
  ...props
}: React.ComponentPropsWithoutRef<typeof RadixDialog.Content> & {
  title?: string;
  description?: string;
}) {
  return (
    <RadixDialog.Portal>
      <RadixDialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[3px] data-[state=open]:animate-in data-[state=closed]:animate-out" />
      <RadixDialog.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50 grid w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-5",
          "rounded-2xl border border-line-strong bg-surface p-6 shadow-2xl shadow-black/40",
          "max-h-[88vh] overflow-y-auto",
          className,
        )}
        {...props}
      >
        <div className="flex items-start justify-between gap-6">
          <div className="space-y-1">
            {title ? <RadixDialog.Title className="display text-2xl">{title}</RadixDialog.Title> : null}
            {description ? (
              <RadixDialog.Description className="text-sm text-muted">
                {description}
              </RadixDialog.Description>
            ) : null}
          </div>
          <RadixDialog.Close className="rounded-full p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-ink">
            <X className="size-4" />
            <span className="sr-only">关闭</span>
          </RadixDialog.Close>
        </div>
        {children}
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
  title,
  description,
  confirmLabel = "确认删除",
  loading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  loading?: boolean;
}) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title} description={description} className="max-w-sm">
        <div className="flex justify-end gap-2">
          <RadixDialog.Close asChild>
            <button className="h-9 rounded-lg border border-line px-4 text-sm hover:bg-surface-2">
              取消
            </button>
          </RadixDialog.Close>
          <button
            onClick={onConfirm}
            disabled={loading}
            className="h-9 rounded-lg bg-rose-500/90 px-4 text-sm font-medium text-white hover:bg-rose-500 disabled:opacity-50"
          >
            {loading ? "处理中…" : confirmLabel}
          </button>
        </div>
      </DialogContent>
    </RadixDialog.Root>
  );
}
