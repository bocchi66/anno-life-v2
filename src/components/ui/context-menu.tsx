"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import {
  clampContextMenuPosition,
  shouldPreserveNativeContextMenu,
} from "@/lib/context-menu";
import { cn } from "@/lib/utils";

export interface ContextMenuPillOption {
  value: string;
  label: string;
  active?: boolean;
  className?: string;
  onSelect: () => void;
}

export type ContextMenuEntry =
  | {
      type: "item";
      label: string;
      icon?: ReactNode;
      hint?: string;
      danger?: boolean;
      disabled?: boolean;
      active?: boolean;
      onSelect: () => void;
    }
  | {
      type: "pills";
      label?: string;
      options: ContextMenuPillOption[];
    }
  | {
      type: "separator";
    };

export interface ContextMenuPayload {
  title?: string;
  subtitle?: string;
  items: ContextMenuEntry[];
}

interface ActiveMenuState {
  x: number;
  y: number;
  payload: ContextMenuPayload;
}

interface ContextMenuContextValue {
  openContextMenu: (event: React.MouseEvent, payload: ContextMenuPayload) => void;
  openContextMenuAt: (x: number, y: number, payload: ContextMenuPayload) => void;
  closeContextMenu: () => void;
}

const ContextMenuContext = createContext<ContextMenuContextValue>({
  openContextMenu: () => {},
  openContextMenuAt: () => {},
  closeContextMenu: () => {},
});

export function useContextMenu() {
  return useContext(ContextMenuContext);
}

export function ContextMenuProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [menu, setMenu] = useState<ActiveMenuState | null>(null);
  const [coords, setCoords] = useState<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const closeContextMenu = useCallback(() => {
    setMenu(null);
  }, []);

  const openContextMenuAt = useCallback(
    (x: number, y: number, payload: ContextMenuPayload) => {
      if (payload.items.length === 0) return;
      setMenu({ x, y, payload });
    },
    [],
  );

  const openContextMenu = useCallback(
    (event: React.MouseEvent, payload: ContextMenuPayload) => {
      const selectionText =
        typeof window !== "undefined" ? (window.getSelection()?.toString() ?? "") : "";
      if (shouldPreserveNativeContextMenu(event.target, selectionText, event.shiftKey)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (payload.items.length === 0) {
        setMenu(null);
        return;
      }
      setMenu({ x: event.clientX, y: event.clientY, payload });
    },
    [],
  );

  useEffect(() => {
    setMenu(null);
  }, [pathname]);

  useEffect(() => {
    function handleGlobalContextMenu(event: MouseEvent) {
      if (event.defaultPrevented) return;
      setMenu(null);
      const selectionText =
        typeof window !== "undefined" ? (window.getSelection()?.toString() ?? "") : "";
      if (shouldPreserveNativeContextMenu(event.target, selectionText, event.shiftKey)) {
        return;
      }
      event.preventDefault();
    }

    document.addEventListener("contextmenu", handleGlobalContextMenu);
    return () => {
      document.removeEventListener("contextmenu", handleGlobalContextMenu);
    };
  }, []);

  useLayoutEffect(() => {
    if (!menu) {
      setCoords(null);
      return;
    }
    const el = menuRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const pos = clampContextMenuPosition(
      menu.x,
      menu.y,
      rect.width || 208,
      rect.height || 200,
      window.innerWidth,
      window.innerHeight,
    );
    setCoords({ x: menu.x, y: menu.y, ...pos });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;

    function handleMouseDown(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenu(null);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenu(null);
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const container = menuRef.current;
        if (!container) return;
        const buttons = Array.from(
          container.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)'),
        );
        if (buttons.length === 0) return;
        event.preventDefault();
        const activeIdx = buttons.findIndex((b) => b === document.activeElement);
        const nextIdx =
          event.key === "ArrowDown"
            ? (activeIdx + 1) % buttons.length
            : (activeIdx - 1 + buttons.length) % buttons.length;
        buttons[nextIdx]?.focus();
      }
    }

    function handleViewportChange() {
      setMenu(null);
    }

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleViewportChange, true);
    window.addEventListener("resize", handleViewportChange);

    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleViewportChange, true);
      window.removeEventListener("resize", handleViewportChange);
    };
  }, [menu]);

  const value = useMemo<ContextMenuContextValue>(
    () => ({ openContextMenu, openContextMenuAt, closeContextMenu }),
    [openContextMenu, openContextMenuAt, closeContextMenu],
  );

  const portal =
    menu && typeof document !== "undefined"
      ? createPortal(
          (() => {
            const fallback =
              typeof window !== "undefined"
                ? clampContextMenuPosition(
                    menu.x,
                    menu.y,
                    208,
                    200,
                    window.innerWidth,
                    window.innerHeight,
                  )
                : { left: menu.x, top: menu.y };
            const left =
              coords && coords.x === menu.x && coords.y === menu.y
                ? coords.left
                : fallback.left;
            const top =
              coords && coords.x === menu.x && coords.y === menu.y
                ? coords.top
                : fallback.top;

            return (
              <div
                ref={menuRef}
                role="menu"
                aria-label={menu.payload.title ?? "快捷操作菜单"}
                style={{ left, top }}
                onContextMenu={(e) => e.preventDefault()}
                className="material-popover fixed z-[140] w-52 rounded-xl border border-line-strong bg-surface p-1.5 shadow-xl"
              >
                {menu.payload.title ? (
                  <div className="mb-1 border-b border-line/70 px-2.5 py-1.5">
                    <p className="truncate text-[11px] font-medium text-ink-soft">
                      {menu.payload.title}
                    </p>
                    {menu.payload.subtitle ? (
                      <p className="mt-0.5 truncate text-[10px] text-muted">
                        {menu.payload.subtitle}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="space-y-0.5">
                  {menu.payload.items.map((entry, idx) => {
                    if (entry.type === "separator") {
                      return <div key={`sep-${idx}`} className="my-1 border-t border-line/70" />;
                    }

                    if (entry.type === "pills") {
                      return (
                        <div key={`pills-${idx}`} className="px-2 py-1">
                          {entry.label ? (
                            <p className="mb-1 text-[10px] font-medium text-muted">{entry.label}</p>
                          ) : null}
                          <div className="flex flex-wrap gap-1">
                            {entry.options.map((opt) => (
                              <button
                                key={opt.value}
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMenu(null);
                                  opt.onSelect();
                                }}
                                className={cn(
                                  "rounded-md border px-1.5 py-0.5 text-[11px] font-medium transition-colors",
                                  opt.active
                                    ? "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent)]"
                                    : "border-line bg-surface-2/50 text-muted hover:border-line-strong hover:text-ink",
                                  opt.className,
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    }

                    return (
                      <button
                        key={`item-${idx}`}
                        type="button"
                        role="menuitem"
                        disabled={entry.disabled}
                        onClick={() => {
                          setMenu(null);
                          entry.onSelect();
                        }}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                          entry.disabled
                            ? "cursor-not-allowed opacity-45"
                            : entry.danger
                              ? "font-medium text-[var(--apple-red)] hover:bg-[color-mix(in_srgb,var(--apple-red)_10%,transparent)]"
                              : entry.active
                                ? "bg-surface-2 font-medium text-ink"
                                : "text-ink hover:bg-surface-2",
                        )}
                      >
                        {entry.icon ? (
                          <span className="grid size-3.5 shrink-0 place-items-center text-muted [&_svg]:size-3.5">
                            {entry.icon}
                          </span>
                        ) : null}
                        <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                        {entry.hint ? (
                          <span className="shrink-0 text-[10px] text-muted">{entry.hint}</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })(),
          document.body,
        )
      : null;

  return (
    <ContextMenuContext.Provider value={value}>
      {children}
      {portal}
    </ContextMenuContext.Provider>
  );
}
