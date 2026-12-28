import { describe, expect, it } from "vitest";
import {
  escapeIntrawordAsterisks,
  extractTagsFromContent,
  normalizeTagName,
  remarkSoftBreaks,
  replaceTagInContent,
  splitContentWithTagHighlights,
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

  it("tokenizes composer content losslessly while masking code, URLs, and headings", () => {
    const sample = [
      "# Heading line",
      "写下 #生活/日常 和 #foo/ 以及 `#codeTag`",
      "链接 https://example.com/#section 与换行",
      "```js\nconst tag = '#fenced';\n```",
      "",
    ].join("\n");

    const tokens = splitContentWithTagHighlights(sample);
    const reconstructed = tokens
      .map((t) => (t.type === "tag" ? `#${t.value}` : t.value))
      .join("");
    expect(reconstructed).toBe(sample);

    const highlighted = tokens.filter((t) => t.type === "tag").map((t) => t.value);
    expect(highlighted).toEqual(["生活/日常", "foo"]);
  });

  it("converts single line breaks in prose to break nodes while preserving code blocks", () => {
    const plugin = remarkSoftBreaks();
    const tree = {
      type: "root",
      children: [
        {
          type: "paragraph",
          children: [{ type: "text", value: "第一行\n第二行\r\n第三行" }],
        },
        {
          type: "code",
          value: "a\nb",
        },
      ],
    };

    plugin(tree);
    expect(tree.children[0]?.children).toEqual([
      { type: "text", value: "第一行" },
      { type: "break" },
      { type: "text", value: "第二行" },
      { type: "break" },
      { type: "text", value: "第三行" },
    ]);
    expect((tree.children[1] as { value?: string }).value).toBe("a\nb");
  });

  it("escapes intraword asterisks while preserving Markdown emphasis, code, and URLs", () => {
    expect(escapeIntrawordAsterisks("vRtdM5F*sfBRS*KJMrzWU%zS")).toBe(
      "vRtdM5F\\*sfBRS\\*KJMrzWU%zS",
    );
    expect(escapeIntrawordAsterisks("算式 2*3*4 与 foo**bar**baz")).toBe(
      "算式 2\\*3\\*4 与 foo\\*\\*bar\\*\\*baz",
    );
    expect(escapeIntrawordAsterisks("hello *world* 和 这是**重点**内容\n* item")).toBe(
      "hello *world* 和 这是**重点**内容\n* item",
    );
    expect(
      escapeIntrawordAsterisks(
        "保留 `a*b*c` 和 https://example.com/a*b*c 以及\n```\nx*y*z\n```",
      ),
    ).toBe("保留 `a*b*c` 和 https://example.com/a*b*c 以及\n```\nx*y*z\n```");
  });
});
