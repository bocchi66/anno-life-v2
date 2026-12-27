import { describe, expect, it } from "vitest";
import {
  WORKBENCH_MODULES,
  parseHiddenModules,
  resolveDefaultHomePath,
  resolveDisplayName,
  serializeHiddenModules,
} from "./workbench-prefs";

describe("workbench preferences helpers", () => {
  it("parses, deduplicates, filters invalid module IDs, and keeps canonical order", () => {
    expect(parseHiddenModules("")).toEqual([]);
    expect(parseHiddenModules("focus, tasks, stats, unknown, focus, archive, timeline, invalid")).toEqual([
      "tasks",
      "focus",
      "archive",
      "timeline",
      "stats",
    ]);
    expect(parseHiddenModules(["habits", "tasks", "habits", "nope"])).toEqual(["tasks", "habits"]);
  });

  it("serializes hidden modules stably", () => {
    expect(serializeHiddenModules(["focus", "tasks", "bogus", "tasks"])).toBe("tasks,focus");
    expect(WORKBENCH_MODULES).toHaveLength(15);
  });

  it("validates default home path against whitelist and falls back to /", () => {
    expect(resolveDefaultHomePath("/")).toBe("/");
    expect(resolveDefaultHomePath("/tasks")).toBe("/tasks");
    expect(resolveDefaultHomePath("/calendar")).toBe("/calendar");
    expect(resolveDefaultHomePath("/timeline")).toBe("/timeline");
    expect(resolveDefaultHomePath("/stats")).toBe("/stats");
    expect(resolveDefaultHomePath("/memos")).toBe("/memos");
    expect(resolveDefaultHomePath(" /archive ")).toBe("/archive");
    expect(resolveDefaultHomePath("https://evil.example")).toBe("/");
    expect(resolveDefaultHomePath("/settings")).toBe("/");
    expect(resolveDefaultHomePath(undefined)).toBe("/");
  });

  it("normalizes workbench display name with fallback and max length", () => {
    expect(resolveDisplayName("")).toBe("Anon Life");
    expect(resolveDisplayName("   ")).toBe("Anon Life");
    expect(resolveDisplayName(null)).toBe("Anon Life");
    expect(resolveDisplayName("  My LifeOS  ")).toBe("My LifeOS");
    expect(resolveDisplayName("A".repeat(60))).toHaveLength(40);
  });
});
