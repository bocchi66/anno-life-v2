import { describe, expect, it } from "vitest";
import { clamp, formatDate, formatHours, formatMinutes, safeNextPath, toDateOnly, yearOf } from "./utils";

describe("formatMinutes", () => {
  it("formats hours and minutes", () => {
    expect(formatMinutes(90)).toBe("1 小时 30 分");
    expect(formatMinutes(120)).toBe("2 小时");
    expect(formatMinutes(45)).toBe("45 分钟");
  });

  it("handles empty values", () => {
    expect(formatMinutes(null)).toBe("—");
    expect(formatMinutes(0)).toBe("—");
  });
});

describe("formatHours", () => {
  it("keeps big numbers compact", () => {
    expect(formatHours(120)).toBe("2h");
    expect(formatHours(90)).toBe("1.5h");
    expect(formatHours(6000)).toBe("100h");
  });
});

describe("formatDate", () => {
  it("formats ISO strings and rejects garbage", () => {
    expect(formatDate("2026-03-09")).toContain("2026");
    expect(formatDate("not-a-date")).toBe("—");
    expect(formatDate(null)).toBe("—");
  });
});

describe("toDateOnly", () => {
  it("normalizes the formats returned by PGlite and node-postgres", () => {
    expect(toDateOnly("1987-09-04")).toBe("1987-09-04");
    expect(toDateOnly("1987-09-04T00:00:00.000Z")).toBe("1987-09-04");
    expect(toDateOnly("1987/9/4")).toBe("1987-09-04");
    expect(toDateOnly(new Date(1987, 8, 4))).toBe("1987-09-04");
    expect(toDateOnly(null)).toBe("");
    expect(toDateOnly("not-a-date")).toBe("");
  });
});

describe("clamp / yearOf", () => {
  it("clamps values", () => {
    expect(clamp(11, 0, 10)).toBe(10);
    expect(clamp(-1, 0, 10)).toBe(0);
  });

  it("reads years", () => {
    expect(yearOf("2024-12-31")).toBe(2024);
    expect(yearOf(null)).toBeNull();
  });
});

describe("safeNextPath", () => {
  it("allows relative app paths and rejects protocol-relative or external URLs", () => {
    expect(safeNextPath("/games?status=in_progress")).toBe("/games?status=in_progress");
    expect(safeNextPath("//evil.com")).toBe("/");
    expect(safeNextPath("/\\evil.com")).toBe("/");
    expect(safeNextPath("https://evil.com")).toBe("/");
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath("")).toBe("/");
  });
});
