"use client";

import * as React from "react";
import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import { cn } from "@/lib/utils";

export type TabsVariant = "default" | "underline" | "pills" | "segmented" | "vertical";
export type TabsSize = "sm" | "md" | "lg";

export interface TabsProps
  extends Omit<
    React.ComponentPropsWithoutRef<typeof BaseTabs.Root>,
    "value" | "defaultValue" | "onValueChange" | "orientation"
  > {
  variant?: TabsVariant;
  size?: TabsSize;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
}

export type TabsListProps = React.ComponentPropsWithoutRef<typeof BaseTabs.List>;

export interface TabsTriggerProps extends Omit<React.ComponentPropsWithoutRef<typeof BaseTabs.Tab>, "value"> {
  value: string;
}

export type TabsContentProps = React.ComponentPropsWithoutRef<typeof BaseTabs.Panel>;

type TabsContextValue = {
  variant: TabsVariant;
  size: TabsSize;
  activeValue: string | null;
};

const TabsContext = React.createContext<TabsContextValue | null>(null);

function useTabsContext(): TabsContextValue {
  const ctx = React.useContext(TabsContext);
  if (!ctx) throw new Error("Tabs subcomponents must be used within <Tabs>");
  return ctx;
}

const triggerSizes: Record<TabsSize, string> = {
  sm: "h-7 px-2.5 text-xs gap-1.5 [&_svg]:size-3",
  md: "h-8 px-3 text-sm gap-2 [&_svg]:size-3.5",
  lg: "h-9 px-3.5 text-[15px] gap-2 [&_svg]:size-4",
};

const listGaps: Record<TabsSize, string> = {
  sm: "gap-0.5",
  md: "gap-1",
  lg: "gap-1",
};

const listVariantClasses: Record<TabsVariant, string> = {
  default: "",
  underline: "border-b border-[var(--border)]",
  pills: "",
  segmented: "rounded-[var(--primitive-radius-control)] p-1",
  vertical: cn("flex-col items-stretch", "border-l border-[var(--border)]", "pl-0"),
};

const triggerBase = cn(
  "relative isolate inline-flex shrink-0 items-center justify-center whitespace-nowrap",
  "font-medium leading-none tracking-[-0.01em] select-none touch-manipulation",
  "rounded-[var(--primitive-radius-item)] outline-none cursor-default",
  "transition-[color,background-color,box-shadow] duration-[var(--primitive-motion-fast)] ease-[var(--primitive-ease,cubic-bezier(0.23,1,0.32,1))]",
  "motion-reduce:transition-none",
  "focus-visible:ring-2 focus-visible:ring-[var(--primitive-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]",
  "data-disabled:pointer-events-none data-disabled:opacity-45",
  "[&_svg]:pointer-events-none [&_svg]:shrink-0",
);

function triggerVariantClasses(variant: TabsVariant, isActive: boolean): string {
  switch (variant) {
    case "default":
      return isActive
        ? "text-[var(--foreground)]"
        : "text-[var(--muted-foreground)] hover:bg-[var(--primitive-surface-hover)] hover:text-[var(--foreground)]";
    case "underline":
      return isActive
        ? "text-[var(--foreground)] rounded-none"
        : "text-[var(--muted-foreground)] rounded-none hover:text-[var(--foreground)]";
    case "pills":
      return isActive
        ? "text-[var(--foreground)] rounded-full"
        : "text-[var(--muted-foreground)] rounded-full hover:bg-[var(--primitive-surface-hover)] hover:text-[var(--foreground)]";
    case "segmented":
      return isActive
        ? "text-[var(--foreground)] z-[1]"
        : "text-[var(--muted-foreground)] z-[1] hover:bg-[var(--primitive-surface-hover)] hover:text-[var(--foreground)]";
    case "vertical":
      return isActive
        ? "text-[var(--foreground)] justify-start rounded-none"
        : "text-[var(--muted-foreground)] justify-start rounded-none hover:bg-[var(--primitive-surface-hover)] hover:text-[var(--foreground)]";
    default:
      return "";
  }
}

export const Tabs = React.forwardRef<HTMLDivElement, TabsProps>(function Tabs(
  { variant = "default", size = "md", value: valueProp, defaultValue, onValueChange, className, children, ...props },
  ref,
) {
  const isControlled = valueProp !== undefined;
  const [internal, setInternal] = React.useState<string | null>(defaultValue ?? null);
  const activeValue: string | null = isControlled ? (valueProp ?? null) : internal;

  const handleValueChange = React.useCallback(
    (value: unknown) => {
      const next = (value ?? null) as string | null;
      if (!isControlled) setInternal(next);
      if (typeof next === "string") onValueChange?.(next);
    },
    [isControlled, onValueChange],
  );

  const ctx = React.useMemo<TabsContextValue>(
    () => ({ variant, size, activeValue }),
    [variant, size, activeValue],
  );

  return (
    <TabsContext.Provider value={ctx}>
      <BaseTabs.Root
        data-wensity-primitive=""
        ref={ref}
        value={activeValue as never}
        defaultValue={defaultValue as never}
        onValueChange={handleValueChange}
        orientation={variant === "vertical" ? "vertical" : "horizontal"}
        data-variant={variant}
        className={cn(variant === "vertical" ? "flex gap-4" : "flex flex-col", className)}
        {...props}
      >
        {children}
      </BaseTabs.Root>
    </TabsContext.Provider>
  );
});

export const TabsList = React.forwardRef<HTMLDivElement, TabsListProps>(function TabsList(
  { className, children, ...props },
  ref,
) {
  const { variant, size } = useTabsContext();
  return (
    <BaseTabs.List
      ref={ref}
      data-variant={variant}
      data-surface={variant === "segmented" ? "well" : undefined}
      className={cn(
        "relative isolate inline-flex items-center",
        listGaps[size],
        listVariantClasses[variant],
        variant === "vertical" && "min-w-[140px]",
        className,
      )}
      {...props}
    >
      {children}
    </BaseTabs.List>
  );
});

export const TabsTrigger = React.forwardRef<HTMLButtonElement, TabsTriggerProps>(function TabsTrigger(
  { value, className, children, ...props },
  ref,
) {
  const { variant, size, activeValue } = useTabsContext();
  const isActive = activeValue === value;

  return (
    <BaseTabs.Tab
      ref={ref}
      value={value}
      data-variant={variant}
      className={cn(
        triggerBase,
        triggerSizes[size],
        triggerVariantClasses(variant, isActive),
        className,
      )}
      {...props}
    >
      {children}

      {variant === "default" && isActive && (
        <span
          aria-hidden="true"
          data-surface="frame"
          className="absolute inset-0 rounded-[var(--primitive-radius-item)]"
          style={{ zIndex: -1 }}
        />
      )}
      {variant === "underline" && isActive && (
        <span
          aria-hidden="true"
          className="absolute inset-x-0 -bottom-px h-[2px] bg-[var(--foreground)]"
          style={{ borderRadius: 1 }}
        />
      )}
      {variant === "pills" && isActive && (
        <span
          aria-hidden="true"
          data-surface="frame"
          className="absolute inset-0 rounded-full"
          style={{ zIndex: -1 }}
        />
      )}
      {variant === "segmented" && isActive && (
        <span
          aria-hidden="true"
          data-surface="control"
          className="absolute inset-0 rounded-[var(--primitive-radius-item)]"
          style={{ zIndex: -1 }}
        />
      )}
      {variant === "vertical" && isActive && (
        <span
          aria-hidden="true"
          className="absolute -left-px top-1 bottom-1 w-[2px] rounded-full bg-[var(--foreground)]"
        />
      )}
    </BaseTabs.Tab>
  );
});

export const TabsContent = React.forwardRef<HTMLDivElement, TabsContentProps>(function TabsContent(
  { className, ...props },
  ref,
) {
  return (
    <BaseTabs.Panel
      ref={ref}
      className={cn(
        "flex-1 outline-none",
        "focus-visible:ring-2 focus-visible:ring-[var(--primitive-ring)] focus-visible:ring-offset-2",
        "transition-opacity duration-[var(--primitive-motion-fast)] ease-[var(--primitive-ease,cubic-bezier(0.23,1,0.32,1))]",
        "data-[starting-style]:opacity-0 data-[ending-style]:opacity-0",
        "motion-reduce:transition-none",
        className,
      )}
      {...props}
    />
  );
});
