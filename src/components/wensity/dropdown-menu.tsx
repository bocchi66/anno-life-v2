"use client";

import * as React from "react";
import { Menu } from "@base-ui/react/menu";
import { Check, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

function adaptOpenChange(
  onOpenChange?: (open: boolean) => void,
): ((open: boolean, details: unknown) => void) | undefined {
  if (!onOpenChange) return undefined;
  return (open) => onOpenChange(open);
}

const menuSurfaceClass = "text-[var(--foreground)]";

const popupMotionClass = cn(
  "origin-[var(--transform-origin)] transform-gpu outline-none",
  "transition-[opacity,scale] duration-[var(--primitive-motion-fast)] ease-[var(--primitive-ease,cubic-bezier(0.23,1,0.32,1))]",
  "data-[ending-style]:duration-[var(--primitive-motion-fast-exit)]",
  "data-[starting-style]:opacity-0 data-[ending-style]:opacity-0",
  "data-[starting-style]:scale-[0.96] data-[ending-style]:scale-[0.96]",
  "motion-reduce:transition-none motion-reduce:data-[starting-style]:scale-100 motion-reduce:data-[ending-style]:scale-100",
);

const itemBaseClass = cn(
  "group/menu-item relative flex min-h-9 w-full cursor-default select-none items-center gap-2.5 rounded-[var(--primitive-radius-item)] px-2.5 py-2 text-left text-sm outline-none",
  "[&_svg]:text-[var(--muted-foreground)]",
  "data-disabled:pointer-events-none data-disabled:opacity-45",
  "data-highlighted:bg-[var(--primitive-surface-selected)] data-highlighted:text-[var(--foreground)]",
);

const itemDestructiveClass = cn(
  "text-[var(--primitive-destructive)] [&_svg]:text-[var(--primitive-destructive)]",
  "data-highlighted:bg-[var(--primitive-destructive-surface)] data-highlighted:text-[var(--primitive-destructive)]",
);

export interface DropdownMenuProps
  extends Omit<React.ComponentPropsWithoutRef<typeof Menu.Root>, "onOpenChange"> {
  onOpenChange?: (open: boolean) => void;
}

export function DropdownMenu({ onOpenChange, modal = false, ...props }: DropdownMenuProps) {
  return <Menu.Root modal={modal} onOpenChange={adaptOpenChange(onOpenChange)} {...props} />;
}

export interface DropdownMenuTriggerProps extends React.ComponentPropsWithoutRef<typeof Menu.Trigger> {
  asChild?: boolean;
}

export function DropdownMenuTrigger({
  asChild = false,
  children,
  className,
  ...props
}: DropdownMenuTriggerProps) {
  if (asChild && React.isValidElement(children)) {
    const nativeButton = typeof children.type === "string" ? children.type === "button" : true;
    return (
      <Menu.Trigger
        nativeButton={nativeButton}
        render={children as React.ReactElement}
        className={className}
        {...props}
      />
    );
  }
  return (
    <Menu.Trigger className={className} {...props}>
      {children}
    </Menu.Trigger>
  );
}

export interface DropdownMenuContentProps
  extends Omit<React.ComponentPropsWithoutRef<typeof Menu.Popup>, "align" | "sideOffset" | "side"> {
  align?: "start" | "center" | "end";
  sideOffset?: number;
  side?: "top" | "right" | "bottom" | "left";
  alignOffset?: number;
  collisionPadding?: number;
  container?: React.ComponentProps<typeof Menu.Portal>["container"];
}

export function DropdownMenuContent({
  className,
  align = "end",
  sideOffset = 6,
  side,
  alignOffset,
  collisionPadding = 12,
  container,
  ...props
}: DropdownMenuContentProps) {
  return (
    <Menu.Portal container={container}>
      <Menu.Positioner
        align={align}
        side={side}
        sideOffset={sideOffset}
        alignOffset={alignOffset}
        collisionPadding={collisionPadding}
        className="z-[var(--primitive-z-popover)] outline-none"
      >
        <Menu.Popup
          data-surface="overlay"
          data-wensity-primitive=""
          className={cn(
            popupMotionClass,
            menuSurfaceClass,
            "min-w-[11rem] rounded-[var(--primitive-radius-popup)] p-1",
            className,
          )}
          {...props}
        />
      </Menu.Positioner>
    </Menu.Portal>
  );
}

export interface DropdownMenuItemProps
  extends Omit<React.ComponentPropsWithoutRef<typeof Menu.Item>, "onSelect"> {
  destructive?: boolean;
  selected?: boolean;
  inset?: boolean;
  asChild?: boolean;
  onSelect?: (event: React.MouseEvent<HTMLElement>) => void;
}

export function DropdownMenuItem({
  className,
  destructive = false,
  selected = false,
  inset = false,
  asChild = false,
  onSelect,
  onClick,
  children,
  ...props
}: DropdownMenuItemProps) {
  const composedClassName = cn(
    itemBaseClass,
    destructive ? itemDestructiveClass : "text-[var(--foreground)]",
    inset && "pl-8",
    className,
  );

  const handleClick = React.useCallback(
    (event: Parameters<NonNullable<React.ComponentPropsWithoutRef<typeof Menu.Item>["onClick"]>>[0]) => {
      onSelect?.(event);
      onClick?.(event);
    },
    [onSelect, onClick],
  );

  if (asChild && React.isValidElement(children)) {
    return (
      <Menu.Item
        className={composedClassName}
        onClick={handleClick}
        render={children as React.ReactElement}
        {...props}
      />
    );
  }

  return (
    <Menu.Item className={composedClassName} onClick={handleClick} {...props}>
      {selected ? (
        <span className="flex size-4 shrink-0 items-center justify-center">
          <Check className="size-3.5" />
        </span>
      ) : null}
      {children}
    </Menu.Item>
  );
}

export type DropdownMenuSeparatorProps = React.ComponentPropsWithoutRef<typeof Menu.Separator>;

export function DropdownMenuSeparator({ className, ...props }: DropdownMenuSeparatorProps) {
  return <Menu.Separator data-groove="horizontal" className={cn("-mx-1 my-1", className)} {...props} />;
}

export type DropdownMenuLabelProps = React.HTMLAttributes<HTMLDivElement>;

export function DropdownMenuLabel({ className, ...props }: DropdownMenuLabelProps) {
  return (
    <div
      className={cn(
        "px-2.5 py-1.5 text-[11px] font-medium tracking-[0.02em] text-[var(--muted-foreground)]",
        className,
      )}
      {...props}
    />
  );
}

export const DropdownMenuGroup = Menu.Group;

export interface DropdownMenuShortcutProps {
  keys: string[];
  className?: string;
}

export function DropdownMenuShortcut({ keys, className }: DropdownMenuShortcutProps) {
  return (
    <span
      className={cn(
        "ml-auto flex items-center gap-0.5 text-[11px] tracking-[0.02em] text-[var(--muted-foreground)]",
        className,
      )}
    >
      {keys.map((key, i) => (
        <kbd
          key={i}
          data-surface="frame"
          className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[var(--primitive-radius-control-sm)] px-1 font-medium leading-none"
        >
          {key}
        </kbd>
      ))}
    </span>
  );
}

export const DropdownMenuSub = Menu.SubmenuRoot;

export type DropdownMenuSubTriggerProps = React.ComponentPropsWithoutRef<typeof Menu.SubmenuTrigger>;

export function DropdownMenuSubTrigger({ className, children, ...props }: DropdownMenuSubTriggerProps) {
  return (
    <Menu.SubmenuTrigger className={cn(itemBaseClass, "pr-2 text-[var(--foreground)]", className)} {...props}>
      {children}
      <span className="ml-auto flex items-center">
        <ChevronRight className="size-3.5 text-[var(--muted-foreground)]" />
      </span>
    </Menu.SubmenuTrigger>
  );
}

export interface DropdownMenuSubContentProps
  extends Omit<React.ComponentPropsWithoutRef<typeof Menu.Popup>, "align" | "sideOffset" | "side"> {
  align?: "start" | "center" | "end";
  sideOffset?: number;
  side?: "top" | "right" | "bottom" | "left";
  alignOffset?: number;
  collisionPadding?: number;
  container?: React.ComponentProps<typeof Menu.Portal>["container"];
}

export function DropdownMenuSubContent({
  className,
  align = "start",
  sideOffset = 2,
  side = "right",
  alignOffset,
  collisionPadding = 8,
  container,
  ...props
}: DropdownMenuSubContentProps) {
  return (
    <Menu.Portal container={container}>
      <Menu.Positioner
        align={align}
        side={side}
        sideOffset={sideOffset}
        alignOffset={alignOffset}
        collisionPadding={collisionPadding}
        className="z-[var(--primitive-z-popover)] outline-none"
      >
        <Menu.Popup
          data-surface="overlay"
          data-wensity-primitive=""
          className={cn(
            popupMotionClass,
            menuSurfaceClass,
            "min-w-[12rem] rounded-[var(--primitive-radius-popup)] p-1",
            className,
          )}
          {...props}
        />
      </Menu.Positioner>
    </Menu.Portal>
  );
}

export type DropdownMenuCheckboxItemProps = React.ComponentPropsWithoutRef<typeof Menu.CheckboxItem>;

export function DropdownMenuCheckboxItem({
  className,
  children,
  ...props
}: DropdownMenuCheckboxItemProps) {
  return (
    <Menu.CheckboxItem className={cn(itemBaseClass, "pl-8 text-[var(--foreground)]", className)} {...props}>
      <span className="absolute left-2.5 flex size-3.5 items-center justify-center">
        <Menu.CheckboxItemIndicator>
          <Check className="size-3.5" />
        </Menu.CheckboxItemIndicator>
      </span>
      {children}
    </Menu.CheckboxItem>
  );
}

export const DropdownMenuRadioGroup = Menu.RadioGroup;
export type DropdownMenuRadioItemProps = React.ComponentPropsWithoutRef<typeof Menu.RadioItem>;

export function DropdownMenuRadioItem({ className, children, ...props }: DropdownMenuRadioItemProps) {
  return (
    <Menu.RadioItem className={cn(itemBaseClass, "pl-8 text-[var(--foreground)]", className)} {...props}>
      <span className="absolute left-2.5 flex size-3.5 items-center justify-center">
        <Menu.RadioItemIndicator>
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" width={12} height={12}>
            <circle cx="8" cy="8" r="4.5" />
          </svg>
        </Menu.RadioItemIndicator>
      </span>
      {children}
    </Menu.RadioItem>
  );
}
