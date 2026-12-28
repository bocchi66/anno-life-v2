"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Palette, Plus, Trash2, X } from "lucide-react";
import {
  TASK_CATEGORY_COLOR_KEYS,
  TASK_CATEGORY_STYLES,
  resolveTagStyle,
  type TaskCategoryColor,
  type TaskCategoryOption,
} from "@/lib/task-categories";
import { cn } from "@/lib/utils";

export function TaskCategoryPicker({
  selected,
  categories,
  onChangeSelected,
  onUpdateCategories,
}: {
  selected: string[];
  categories: TaskCategoryOption[];
  onChangeSelected: (next: string[]) => void;
  onUpdateCategories: (next: TaskCategoryOption[]) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [newColor, setNewColor] = useState<TaskCategoryColor>("blue");
  const [editingColorFor, setEditingColorFor] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setEditingColorFor(null);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    function onMouseDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [open]);

  const trimmedQuery = query.trim().slice(0, 24);
  const hasExactMatch = useMemo(
    () => Boolean(trimmedQuery && categories.some((c) => c.name === trimmedQuery)),
    [categories, trimmedQuery],
  );

  const filtered = useMemo(() => {
    if (!trimmedQuery) return categories;
    const lower = trimmedQuery.toLowerCase();
    return categories.filter((c) => c.name.toLowerCase().includes(lower));
  }, [categories, trimmedQuery]);

  function toggleSelect(name: string) {
    if (selected.includes(name)) {
      onChangeSelected(selected.filter((item) => item !== name));
    } else {
      onChangeSelected([...selected, name]);
    }
  }

  function removeSelected(name: string) {
    onChangeSelected(selected.filter((item) => item !== name));
  }

  async function createCustomCategory() {
    if (!trimmedQuery || saving) return;
    if (hasExactMatch) {
      if (!selected.includes(trimmedQuery)) {
        onChangeSelected([...selected, trimmedQuery]);
      }
      setQuery("");
      return;
    }
    const nextList: TaskCategoryOption[] = [...categories, { name: trimmedQuery, color: newColor }];
    setSaving(true);
    try {
      await onUpdateCategories(nextList);
      if (!selected.includes(trimmedQuery)) {
        onChangeSelected([...selected, trimmedQuery]);
      }
      setQuery("");
      const currentIdx = TASK_CATEGORY_COLOR_KEYS.indexOf(newColor);
      setNewColor(TASK_CATEGORY_COLOR_KEYS[(currentIdx + 1) % TASK_CATEGORY_COLOR_KEYS.length] ?? "blue");
    } finally {
      setSaving(false);
    }
  }

  async function changeCategoryColor(name: string, color: TaskCategoryColor) {
    const nextList = categories.map((c) => (c.name === name ? { ...c, color } : c));
    setEditingColorFor(null);
    await onUpdateCategories(nextList);
  }

  async function deleteCategory(name: string) {
    const nextList = categories.filter((c) => c.name !== name);
    await onUpdateCategories(nextList);
  }

  return (
    <div ref={containerRef} className="relative">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen((prev) => !prev);
          }
        }}
        className={cn(
          "flex min-h-8 w-full cursor-pointer flex-wrap items-center gap-1.5 rounded-lg px-2 py-1 text-left transition-colors hover:bg-surface-2/70",
          open && "bg-surface-2/80 ring-1 ring-line-strong",
        )}
        aria-expanded={open}
        aria-label="选择待办类型"
      >
        {selected.length === 0 ? (
          <span className="text-xs text-muted/75">选择或创建待办类型…</span>
        ) : (
          selected.map((tag) => {
            const style = resolveTagStyle(tag, categories);
            return (
              <span
                key={tag}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium",
                  style.pillClass,
                )}
              >
                <span>{tag}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeSelected(tag);
                  }}
                  className="rounded-sm opacity-65 transition-opacity hover:opacity-100"
                  aria-label={`移除 ${tag}`}
                >
                  <X className="size-3" />
                </button>
              </span>
            );
          })
        )}
      </div>

      {open ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute left-0 top-full z-40 mt-1.5 w-[min(100%,320px)] rounded-xl border border-line-strong bg-surface p-2 shadow-xl"
        >
          <div className="flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/60 px-2.5 py-1.5">
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setOpen(false);
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  void createCustomCategory();
                }
              }}
              placeholder="搜索或输入新类型后按回车…"
              className="w-full bg-transparent text-xs text-ink outline-none placeholder:text-muted/75"
              maxLength={24}
            />
          </div>

          <p className="mt-2 px-1.5 text-[11px] text-muted">选择或创建一个选项（支持多选）</p>

          <div className="mt-1 max-h-56 space-y-0.5 overflow-y-auto pr-0.5">
            {filtered.map((cat) => {
              const isSelected = selected.includes(cat.name);
              const style = TASK_CATEGORY_STYLES[cat.color] ?? TASK_CATEGORY_STYLES.gray;
              const isColorEditing = editingColorFor === cat.name;

              return (
                <div key={cat.name} className="rounded-lg">
                  <div className="group flex items-center gap-1.5 px-1.5 py-1 transition-colors hover:bg-surface-2/80">
                    <button
                      type="button"
                      onClick={() => toggleSelect(cat.name)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span
                        className={cn(
                          "grid size-4 shrink-0 place-items-center rounded border text-white transition-colors",
                          isSelected
                            ? "border-[var(--accent)] bg-[var(--accent)]"
                            : "border-line-strong bg-transparent",
                        )}
                      >
                        {isSelected ? <Check className="size-3" /> : null}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium",
                          style.pillClass,
                        )}
                      >
                        {cat.name}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setEditingColorFor(isColorEditing ? null : cat.name)}
                      title="更改颜色"
                      className="grid size-6 shrink-0 place-items-center rounded-md text-muted opacity-0 transition-opacity hover:bg-surface-3 hover:text-ink group-hover:opacity-100"
                      aria-label={`修改 ${cat.name} 颜色`}
                    >
                      <Palette className="size-3" />
                    </button>

                    <button
                      type="button"
                      onClick={() => void deleteCategory(cat.name)}
                      title="从类型列表删除"
                      className="grid size-6 shrink-0 place-items-center rounded-md text-muted opacity-0 transition-opacity hover:bg-surface-3 hover:text-[var(--apple-red)] group-hover:opacity-100"
                      aria-label={`删除 ${cat.name}`}
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>

                  {isColorEditing ? (
                    <div className="flex flex-wrap items-center gap-1.5 px-2.5 pb-2 pt-1">
                      {TASK_CATEGORY_COLOR_KEYS.map((colorKey) => (
                        <button
                          key={colorKey}
                          type="button"
                          onClick={() => void changeCategoryColor(cat.name, colorKey)}
                          title={TASK_CATEGORY_STYLES[colorKey].label}
                          className={cn(
                            "size-4 rounded-full border border-black/10 transition-transform hover:scale-110",
                            TASK_CATEGORY_STYLES[colorKey].dotClass,
                            cat.color === colorKey && "ring-2 ring-ink ring-offset-1 ring-offset-surface",
                          )}
                          aria-label={TASK_CATEGORY_STYLES[colorKey].label}
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}

            {trimmedQuery && !hasExactMatch ? (
              <div className="mt-1 space-y-1.5 border-t border-line pt-1.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void createCustomCategory()}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-surface-2"
                >
                  <Plus className="size-3.5 shrink-0 text-[var(--accent)]" />
                  <span className="text-muted">创建</span>
                  <span
                    className={cn(
                      "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium",
                      TASK_CATEGORY_STYLES[newColor].pillClass,
                    )}
                  >
                    {trimmedQuery}
                  </span>
                </button>
                <div className="flex items-center gap-1.5 px-2 pb-1">
                  <span className="text-[11px] text-muted">配色：</span>
                  {TASK_CATEGORY_COLOR_KEYS.map((colorKey) => (
                    <button
                      key={colorKey}
                      type="button"
                      onClick={() => setNewColor(colorKey)}
                      title={TASK_CATEGORY_STYLES[colorKey].label}
                      className={cn(
                        "size-3.5 rounded-full border border-black/10 transition-transform hover:scale-110",
                        TASK_CATEGORY_STYLES[colorKey].dotClass,
                        newColor === colorKey && "ring-2 ring-ink ring-offset-1 ring-offset-surface",
                      )}
                      aria-label={`配色 ${TASK_CATEGORY_STYLES[colorKey].label}`}
                    />
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
