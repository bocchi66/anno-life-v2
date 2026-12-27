import { describe, expect, it } from "vitest";
import {
  extractTagsFromContent,
  normalizeTagName,
  replaceTagInContent,
  splitTextWithTags,
} from "./memo-tags";

describe("memo-tags utilities", () => {
  it("normalizes valid tag names and rejects whitespace or hash", () => {
    expect(normalizeTagName("#工作/架构/")).toBe("工作/架构");
    expect(normalizeTagName("  reading  ")).toBe("reading");
    expect(normalizeTagName("bad tag")).toBe("");
    expect(normalizeTagName("a#b")).toBe("");
    expect(normalizeTagName("###")).toBe("");
  });

  it("extracts inline tags while ignoring markdown headings, URLs, and code", () => {
    const content = [
      "# 这是 Markdown 标题不算标签",
      "今天推进了 #工作/重构 与 #随想，还看了（#读书/哲学）",
      "网址 https://example.com/#section 与 `#codeTag` 忽略",
      "```ts\nconst s = '#fenced';\n```",
    ].join("\n");

    expect(extractTagsFromContent(content)).toEqual(["工作/重构", "随想", "读书/哲学"]);
  });

  it("splits text into plain and tag tokens accurately", () => {
    expect(splitTextWithTags("阅读 #读书/笔记 后总结 #感悟！")).toEqual([
      { type: "text", value: "阅读 " },
      { type: "tag", value: "读书/笔记" },
      { type: "text", value: " 后总结 " },
      { type: "tag", value: "感悟" },
      { type: "text", value: "！" },
    ]);

    expect(splitTextWithTags("https://example.com/#anchor")).toEqual([
      { type: "text", value: "https://example.com/#anchor" },
    ]);
  });

  it("renames or deletes exact and child tags safely without mutating code or URLs", () => {
    const source = [
      "笔记 #读书 与 #读书/历史，跳过 #读书馆",
      "保留 `#读书` 与 https://site.test/#读书",
    ].join("\n");

    const renamed = replaceTagInContent(source, "读书", "阅读");
    expect(renamed).toContain("笔记 #阅读 与 #阅读/历史，跳过 #读书馆");
    expect(renamed).toContain("保留 `#读书` 与 https://site.test/#读书");

    const deleted = replaceTagInContent(source, "读书", null);
    expect(deleted).toContain("笔记 与 ，跳过 #读书馆");
    expect(deleted).toContain("保留 `#读书` 与 https://site.test/#读书");
  });
});
