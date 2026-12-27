"use client";

import * as React from "react";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent as WensityDialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogScrollBody,
  DialogTitle,
  DialogTrigger,
  type DialogContentProps as WensityDialogContentProps,
} from "@/components/wensity/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export {
  Dialog,
  DialogBody,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogScrollBody,
  DialogTitle,
  DialogTrigger,
};

export interface DialogContentProps extends WensityDialogContentProps {
  title?: string;
  description?: string;
}

export function DialogContent({
  className,
  children,
  title,
  description,
  ...props
}: DialogContentProps) {
  return (
    <WensityDialogContent
      className={cn("max-h-[88vh] overflow-y-auto p-6", className)}
      accessibilityTitle={title ?? "对话框"}
      {...props}
    >
      {title || description ? (
        <div className="mb-4 space-y-1 pr-8">
          {title ? <DialogTitle className="display pr-0 text-2xl font-normal">{title}</DialogTitle> : null}
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </div>
      ) : null}
      <div className="space-y-4">{children}</div>
    </WensityDialogContent>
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title} description={description} className="max-w-sm">
        <div className="flex justify-end gap-2 pt-1">
          <DialogClose asChild>
            <Button type="button" variant="outline" size="sm">
              取消
            </Button>
          </DialogClose>
          <Button
            type="button"
            variant="danger"
            size="sm"
            onClick={onConfirm}
            loading={loading}
          >
            {loading ? "处理中…" : confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
