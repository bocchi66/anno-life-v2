import { describe, expect, it } from "vitest";
import {
  DEFAULT_TASK_CATEGORIES,
  parseTaskCategories,
  resolveTagStyle,
  serializeTaskCategories,
} from "./task-categories";

describe("task categories helpers", () => {
  it("falls back to built-in Notion presets on empty or invalid input", () => {
    expect(parseTaskCategories("")).toEqual(DEFAULT_TASK_CATEGORIES);
    expect(parseTaskCategories(null)).toEqual(DEFAULT_TASK_CATEGORIES);
    expect(parseTaskCategories("not-valid-json")).toEqual(DEFAULT_TASK_CATEGORIES);
  });

  it("deduplicates, trims names, normalizes colors, and preserves explicit empty list", () => {
    expect(parseTaskCategories("[]")).toEqual([]);
    const parsed = parseTaskCategories(
      JSON.stringify([
        { name: "  个人 ", color: "yellow" },
        { name: "个人", color: "blue" },
        { name: "摄影", color: "invalid-color" },
        { name: "   ", color: "red" },
      ]),
    );
    expect(parsed).toEqual([
      { name: "个人", color: "yellow" },
      { name: "摄影", color: "pink" },
    ]);

    const encoded = serializeTaskCategories(parsed);
    expect(parseTaskCategories(encoded)).toEqual(parsed);
  });

  it("resolves matched category color and gives deterministic fallback for legacy tags", () => {
    const custom = [{ name: "旅游", color: "teal" as const }];
    expect(resolveTagStyle("旅游", custom).color).toBe("teal");

    const fallback1 = resolveTagStyle("临时标签", custom);
    const fallback2 = resolveTagStyle("临时标签", custom);
    expect(fallback1.color).toBe(fallback2.color);
    expect(fallback1.pillClass).toBeTruthy();
  });
});
