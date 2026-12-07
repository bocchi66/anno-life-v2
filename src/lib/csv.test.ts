import { describe, expect, it } from "vitest";
import { normalizeStatus, normalizeType, parseCsv, toCsv } from "./csv";

describe("parseCsv", () => {
  it("parses simple rows", () => {
    expect(parseCsv("a,b\n1,2\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("handles quoted fields and escaped quotes", () => {
    const rows = parseCsv('title,note\n"Hello, world","She said ""hi"""\n');
    expect(rows[1]).toEqual(["Hello, world", 'She said "hi"']);
  });

  it("ignores blank lines", () => {
    expect(parseCsv("a,b\n\n1,2\n\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("toCsv", () => {
  it("escapes commas, quotes and newlines", () => {
    const csv = toCsv(["a", "b"], [["x,y", 'q"z']]);
    expect(csv).toBe('a,b\r\n"x,y","q""z"');
  });
});

describe("normalisers", () => {
  it("maps Chinese and English type names", () => {
    expect(normalizeType("游戏")).toBe("game");
    expect(normalizeType("TV")).toBe("tv");
    expect(normalizeType("书籍")).toBe("book");
    expect(normalizeType("unknown")).toBeNull();
  });

  it("maps Goodreads shelves and Chinese statuses", () => {
    expect(normalizeStatus("currently-reading")).toBe("in_progress");
    expect(normalizeStatus("read")).toBe("completed");
    expect(normalizeStatus("弃坑")).toBe("dropped");
  });
});
