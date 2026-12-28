"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Pencil, RotateCcw, Trash2 } from "lucide-react";
import type { TaskItem } from "./types";

export interface TaskContextMenuState {
  x: number;
  y: number;
  task: TaskItem;
}

export function TaskContextMenu({
  state,
  onClose,
  onEdit,
  onToggleDone,
  onRequestDelete,
}: {
  state: TaskContextMenuState | null;
  onClose: () => void;
  onEdit: (task: TaskItem) => void;
  onToggleDone: (task: TaskItem) => void;
  onRequestDelete: (task: TaskItem) => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);

  useLayoutEffect(() => {
    if (!state) {
      setCoords(null);
      return;
    }
    const el = menuRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const width = rect.width || 192;
    const height = rect.height || 160;
    const margin = 8;

    let left = state.x;
    if (left + width + margin > window.innerWidth) {
      left = state.x - width;
    }
    left = Math.max(
      margin,
      Math.min(left, Math.max(margin, window.innerWidth - width - margin)),
    );

    let top = state.y;
    if (top + height + margin > window.innerHeight) {
      top = state.y - height;
    }
    top = Math.max(
      margin,
      Math.min(top, Math.max(margin, window.innerHeight - height - margin)),
    );

    setCoords({ x: state.x, y: state.y, left, top });
  }, [state]);

  useEffect(() => {
    if (!state) return;

    function handleMouseDown(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    function handleViewportChange() {
      onClose();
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
  }, [state, onClose]);

  if (!state || typeof document === "undefined") return null;

  const { x, y, task } = state;
  const done = task.status === "done";
  const fallbackLeft =
    typeof window !== "undefined" ? Math.max(8, Math.min(x, window.innerWidth - 204)) : x;
  const fallbackTop =
    typeof window !== "undefined" ? Math.max(8, Math.min(y, window.innerHeight - 172)) : y;
  const left = coords && coords.x === x && coords.y === y ? coords.left : fallbackLeft;
  const top = coords && coords.x === x && coords.y === y ? coords.top : fallbackTop;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={`操作 ${task.title}`}
      style={{ left, top }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[120] w-48 rounded-xl border border-line-strong bg-surface p-1.5 shadow-xl"
    >
      <p className="mb-1 truncate border-b border-line/70 px-2.5 py-1 text-[11px] font-medium text-muted">
        {task.title}
      </p>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onEdit(task);
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink transition-colors hover:bg-surface-2"
      >
        <Pencil className="size-3.5 text-muted" />
        <span>编辑详情</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onToggleDone(task);
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink transition-colors hover:bg-surface-2"
      >
        {done ? (
          <>
            <RotateCcw className="size-3.5 text-muted" />
            <span>标为未完成</span>
          </>
        ) : (
          <>
            <CheckCircle2 className="size-3.5 text-[var(--apple-green)]" />
            <span>标记已完成</span>
          </>
        )}
      </button>

      <div className="my-1 border-t border-line/70" />

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onRequestDelete(task);
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--apple-red)] transition-colors hover:bg-[color-mix(in_srgb,var(--apple-red)_10%,transparent)]"
      >
        <Trash2 className="size-3.5" />
        <span>删除待办</span>
      </button>
    </div>,
    document.body,
  );
}
