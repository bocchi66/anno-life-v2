"use client";

import * as React from "react";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const modalSurfaceClass = "isolate overflow-hidden rounded-[var(--primitive-radius-surface)]";

const backdropClass = cn(
  "fixed inset-0 z-[var(--primitive-z-overlay)] bg-[var(--primitive-backdrop)] backdrop-blur-[2px]",
  "transition-opacity duration-[var(--primitive-motion-slow)] ease-[var(--primitive-ease,cubic-bezier(0.23,1,0.32,1))]",
  "data-[starting-style]:opacity-0 data-[ending-style]:opacity-0",
  "motion-reduce:transition-none",
);

const popupMotionClass = cn(
  "transition-[opacity,scale] duration-[var(--primitive-motion-slow)] ease-[var(--primitive-ease,cubic-bezier(0.23,1,0.32,1))]",
  "data-[ending-style]:duration-[var(--primitive-motion-slow-exit)]",
  "data-[starting-style]:opacity-0 data-[ending-style]:opacity-0",
  "data-[starting-style]:scale-[0.965] data-[ending-style]:scale-[0.965]",
  "motion-reduce:transition-none motion-reduce:data-[starting-style]:scale-100 motion-reduce:data-[ending-style]:scale-100",
);

const fullscreenMotionClass = cn(
  "transition-[opacity,scale] duration-[var(--primitive-motion-slow)] ease-[var(--primitive-ease,cubic-bezier(0.23,1,0.32,1))]",
  "data-[ending-style]:duration-[var(--primitive-motion-slow-exit)]",
  "data-[starting-style]:opacity-0 data-[ending-style]:opacity-0",
  "data-[starting-style]:scale-[0.985] data-[ending-style]:scale-[0.985]",
  "motion-reduce:transition-none motion-reduce:data-[starting-style]:scale-100 motion-reduce:data-[ending-style]:scale-100",
);

function hasDialogTitle(children: React.ReactNode): boolean {
  return React.Children.toArray(children).some((child) => {
    if (!React.isValidElement(child)) return false;
    if (child.type === DialogTitle || child.type === BaseDialog.Title) return true;
    return hasDialogTitle((child.props as { children?: React.ReactNode }).children);
  });
}

function adaptOpenChange(
  onOpenChange?: (open: boolean) => void,
): ((open: boolean, details: unknown) => void) | undefined {
  if (!onOpenChange) return undefined;
  return (open) => onOpenChange(open);
}

export type DialogVariant = "default" | "confirmation" | "form" | "fullscreen" | "scrollable";

export interface DialogProps
  extends Omit<React.ComponentPropsWithoutRef<typeof BaseDialog.Root>, "onOpenChange"> {
  onOpenChange?: (open: boolean) => void;
}

export function Dialog({ onOpenChange, modal = true, children, ...props }: DialogProps) {
  return (
    <BaseDialog.Root modal={modal} onOpenChange={adaptOpenChange(onOpenChange)} {...props}>
      {children}
    </BaseDialog.Root>
  );
}

export interface DialogTriggerProps extends React.ComponentPropsWithoutRef<typeof BaseDialog.Trigger> {
  asChild?: boolean;
}

export function DialogTrigger({ asChild = false, children, ...props }: DialogTriggerProps) {
  if (asChild && React.isValidElement(children)) {
    const nativeButton = typeof children.type === "string" ? children.type === "button" : true;
    return (
      <BaseDialog.Trigger nativeButton={nativeButton} render={children as React.ReactElement} {...props} />
    );
  }
  return <BaseDialog.Trigger {...props}>{children}</BaseDialog.Trigger>;
}

export interface DialogCloseProps extends React.ComponentPropsWithoutRef<typeof BaseDialog.Close> {
  asChild?: boolean;
}

export function DialogClose({ asChild = false, children, ...props }: DialogCloseProps) {
  if (asChild && React.isValidElement(children)) {
    const nativeButton = typeof children.type === "string" ? children.type === "button" : true;
    return (
      <BaseDialog.Close nativeButton={nativeButton} render={children as React.ReactElement} {...props} />
    );
  }
  return <BaseDialog.Close {...props}>{children}</BaseDialog.Close>;
}

export const DialogPortal = BaseDialog.Portal;
export type DialogOverlayProps = React.ComponentPropsWithoutRef<typeof BaseDialog.Backdrop>;

export function DialogOverlay({ className, ...props }: DialogOverlayProps) {
  return <BaseDialog.Backdrop className={cn(backdropClass, className)} {...props} />;
}

export interface DialogContentProps extends React.ComponentPropsWithoutRef<typeof BaseDialog.Popup> {
  variant?: DialogVariant;
  showClose?: boolean;
  container?: React.ComponentPropsWithoutRef<typeof BaseDialog.Portal>["container"];
  accessibilityTitle?: string;
}

const contentVariants: Record<DialogVariant, string> = {
  default: "relative w-[calc(100vw-2rem)] max-w-[480px] outline-none",
  confirmation: "relative w-[calc(100vw-2rem)] max-w-[420px] outline-none",
  form: "relative w-[calc(100vw-2rem)] max-w-[540px] outline-none",
  fullscreen:
    "relative flex h-full w-full flex-col outline-none sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:w-[calc(100vw-2rem)] md:max-h-[calc(100dvh-3rem)]",
  scrollable: "relative flex max-h-[min(88vh,720px)] w-[calc(100vw-2rem)] max-w-[520px] flex-col outline-none",
};

export function DialogContent({
  className,
  children,
  variant = "default",
  showClose = true,
  container,
  accessibilityTitle = "Dialog",
  ...props
}: DialogContentProps) {
  const isFullscreen = variant === "fullscreen";
  const isScrollable = variant === "scrollable";
  const hasProvidedTitle = hasDialogTitle(children);

  return (
    <BaseDialog.Portal container={container}>
      <BaseDialog.Backdrop className={backdropClass} />
      <BaseDialog.Viewport
        className={cn(
          "fixed inset-0 z-[var(--primitive-z-overlay)] flex outline-none",
          isFullscreen
            ? "items-stretch justify-stretch p-3 sm:items-center sm:justify-center sm:p-4 md:p-6"
            : "items-center justify-center p-4",
        )}
      >
        <BaseDialog.Popup
          data-surface="modal"
          data-wensity-primitive=""
          className={cn(
            contentVariants[variant],
            modalSurfaceClass,
            isFullscreen && "rounded-[var(--primitive-radius-surface)]",
            isScrollable && "min-h-0 overflow-hidden",
            isFullscreen ? fullscreenMotionClass : popupMotionClass,
            className,
          )}
          {...props}
        >
          {hasProvidedTitle ? null : (
            <BaseDialog.Title className="sr-only">{accessibilityTitle}</BaseDialog.Title>
          )}
          <div className={cn(isScrollable && "flex min-h-0 flex-1 flex-col", !isScrollable && "relative")}>
            {children}
            {showClose ? (
              <BaseDialog.Close
                className={cn(
                  "absolute right-3 top-3 z-10 inline-flex size-8 items-center justify-center rounded-[var(--primitive-radius-control-sm)]",
                  "border border-transparent text-[var(--muted-foreground)]",
                  "transition-[background-color,border-color,color] duration-[var(--primitive-motion-fast)] ease-[var(--primitive-ease)]",
                  "hover:border-[var(--border)] hover:bg-[var(--primitive-surface-hover)] hover:text-[var(--foreground)]",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primitive-ring)]",
                )}
                aria-label="关闭"
              >
                <X className="size-4" />
              </BaseDialog.Close>
            ) : null}
          </div>
        </BaseDialog.Popup>
      </BaseDialog.Viewport>
    </BaseDialog.Portal>
  );
}

export function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div data-carve="bottom" className={cn("px-5 py-4 sm:px-6 sm:py-5", className)} {...props} />;
}

export function DialogBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-5 py-4 sm:px-6 sm:py-5", className)} {...props} />;
}

export function DialogScrollBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6 sm:py-5", className)}
      {...props}
    />
  );
}

export function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-surface="footer"
      className={cn("flex flex-col-reverse gap-2 px-5 py-4 sm:flex-row sm:justify-end sm:px-6", className)}
      {...props}
    />
  );
}

export function DialogTitle({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof BaseDialog.Title>) {
  return (
    <BaseDialog.Title
      className={cn(
        "pr-8 font-[family-name:var(--primitive-font-display)] text-base font-semibold tracking-[-0.015em] text-[var(--foreground)] sm:text-[17px]",
        className,
      )}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof BaseDialog.Description>) {
  return (
    <BaseDialog.Description
      className={cn("mt-1.5 text-[13px] leading-[1.55] text-[var(--muted-foreground)]", className)}
      {...props}
    />
  );
}
