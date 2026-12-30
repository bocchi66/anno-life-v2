import { describe, expect, it } from "vitest";
import {
  clampContextMenuPosition,
  isEditableContextTarget,
  shouldPreserveNativeContextMenu,
} from "./context-menu";

describe("context-menu helpers", () => {
  it("recognizes editable targets and excludes non-text inputs", () => {
    expect(isEditableContextTarget(null)).toBe(false);
    expect(isEditableContextTarget({ tagName: "DIV" } as unknown as EventTarget)).toBe(false);
    expect(isEditableContextTarget({ tagName: "TEXTAREA" } as unknown as EventTarget)).toBe(true);
    expect(
      isEditableContextTarget({ tagName: "INPUT", type: "text" } as unknown as EventTarget),
    ).toBe(true);
    expect(
      isEditableContextTarget({ tagName: "INPUT", type: "search" } as unknown as EventTarget),
    ).toBe(true);
    expect(
      isEditableContextTarget({ tagName: "INPUT", type: "checkbox" } as unknown as EventTarget),
    ).toBe(false);
    expect(
      isEditableContextTarget({ tagName: "INPUT", type: "button" } as unknown as EventTarget),
    ).toBe(false);
    expect(
      isEditableContextTarget({
        tagName: "SPAN",
        closest: () => ({ tagName: "DIV" }),
      } as unknown as EventTarget),
    ).toBe(true);
  });

  it("preserves native menu for Shift key, selection text, and editable targets", () => {
    const divTarget = { tagName: "DIV" } as unknown as EventTarget;
    const inputTarget = { tagName: "INPUT", type: "text" } as unknown as EventTarget;

    expect(shouldPreserveNativeContextMenu(divTarget, "", false)).toBe(false);
    expect(shouldPreserveNativeContextMenu(divTarget, "   ", false)).toBe(false);
    expect(shouldPreserveNativeContextMenu(divTarget, "", true)).toBe(true);
    expect(shouldPreserveNativeContextMenu(divTarget, "selected words", false)).toBe(true);
    expect(shouldPreserveNativeContextMenu(inputTarget, "", false)).toBe(true);
  });

  it("flips and clamps menu coordinates within viewport bounds", () => {
    expect(clampContextMenuPosition(100, 120, 208, 180, 1280, 800)).toEqual({
      left: 100,
      top: 120,
    });

    // Near bottom-right corner -> flips left & up
    expect(clampContextMenuPosition(1250, 770, 208, 180, 1280, 800)).toEqual({
      left: 1042,
      top: 590,
    });

    // Narrow mobile viewport -> clamps cleanly to margin
    expect(clampContextMenuPosition(40, 40, 260, 200, 280, 240, 8)).toEqual({
      left: 8,
      top: 8,
    });
    expect(clampContextMenuPosition(20, 20, 260, 200, 200, 180, 8)).toEqual({
      left: 8,
      top: 8,
    });
  });
});
