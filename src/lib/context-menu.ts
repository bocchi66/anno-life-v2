const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

interface TargetElementLike {
  tagName?: string;
  type?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
}

/**
 * Determine whether a DOM event target is an editable text input, textarea,
 * or contentEditable region where browser native edit context menus should remain available.
 */
export function isEditableContextTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as TargetElementLike;
  const tag = typeof el.tagName === "string" ? el.tagName.toUpperCase() : "";

  if (tag === "TEXTAREA") return true;

  if (tag === "INPUT") {
    const inputType = typeof el.type === "string" ? el.type.toLowerCase() : "text";
    return !NON_TEXT_INPUT_TYPES.has(inputType);
  }

  if (el.isContentEditable === true) return true;

  const contentEditableAttr = el.getAttribute?.("contenteditable");
  if (contentEditableAttr === "" || contentEditableAttr === "true" || contentEditableAttr === "plaintext-only") {
    return true;
  }

  if (typeof el.closest === "function") {
    return Boolean(
      el.closest('[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]'),
    );
  }

  return false;
}

/**
 * Determine whether the native browser context menu should be preserved:
 * - Shift+RightClick debug escape hatch
 * - Right-clicking inside editable controls
 * - Right-clicking when non-whitespace text is selected
 */
export function shouldPreserveNativeContextMenu(
  target: EventTarget | null,
  selectionText: string,
  shiftKey: boolean,
): boolean {
  if (shiftKey) return true;
  if (isEditableContextTarget(target)) return true;
  if (selectionText.trim().length > 0) return true;
  return false;
}

/**
 * Position a context menu near `(x, y)`, flipping horizontally or vertically
 * if it would overflow the viewport and clamping within `[margin, viewport - size - margin]`.
 */
export function clampContextMenuPosition(
  x: number,
  y: number,
  menuWidth: number,
  menuHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = 8,
): { left: number; top: number } {
  const safeW = Math.max(0, menuWidth);
  const safeH = Math.max(0, menuHeight);

  let left = x;
  if (left + safeW + margin > viewportWidth) {
    left = x - safeW;
  }
  const maxLeft = Math.max(margin, viewportWidth - safeW - margin);
  left = Math.max(margin, Math.min(left, maxLeft));

  let top = y;
  if (top + safeH + margin > viewportHeight) {
    top = y - safeH;
  }
  const maxTop = Math.max(margin, viewportHeight - safeH - margin);
  top = Math.max(margin, Math.min(top, maxTop));

  return { left, top };
}
