import { describe, expect, it } from "vitest";
import {
  applyMarkdownCommand,
  computeDocumentStats,
  extractMarkdownHeadings,
  handleSmartEnter,
  handleSmartTab,
  normalizeDocTag,
} from "./doc-editor";

describe("doc-editor pure helpers", () => {
  it("applies headings, inline formatting toggles, multiline list prefixes, and callout blocks", () => {
    // Add H2, upgrade to H1, toggle off H1
    const rH2 = applyMarkdownCommand("目标总结", 0, 0, "h2");
    expect(rH2.nextValue).toBe("## 目标总结");
    const rH1 = applyMarkdownCommand(rH2.nextValue, 0, 0, "h1");
    expect(rH1.nextValue).toBe("# 目标总结");
    const rToggleOff = applyMarkdownCommand(rH1.nextValue, 0, 0, "h1");
    expect(rToggleOff.nextValue).toBe("目标总结");

    // Bold wrap & unwrap toggle
    const wrapped = applyMarkdownCommand("hello world", 6, 11, "bold");
    expect(wrapped.nextValue).toBe("hello **world**");
    expect(wrapped.nextValue.slice(wrapped.selectionStart, wrapped.selectionEnd)).toBe("world");
    const unwrapped = applyMarkdownCommand(
      wrapped.nextValue,
      wrapped.selectionStart,
      wrapped.selectionEnd,
      "bold",
    );
    expect(unwrapped.nextValue).toBe("hello world");

    // Multiline ordered list prefixing
    const listRes = applyMarkdownCommand("第一条\n第二条", 0, 7, "ol");
    expect(listRes.nextValue).toBe("1. 第一条\n2. 第二条");

    // Link insertion selects URL placeholder cleanly
    const linkRes = applyMarkdownCommand("看文档", 0, 3, "link");
    expect(linkRes.nextValue).toBe("[看文档](https://)");
    expect(linkRes.nextValue.slice(linkRes.selectionStart, linkRes.selectionEnd)).toBe("https://");

    // Callout selection points inside content after "> **提示**："
    const calloutRes = applyMarkdownCommand("", 0, 0, "callout");
    expect(calloutRes.nextValue).toBe("> **提示**：核心提示或补充说明…");
    expect(calloutRes.nextValue.slice(calloutRes.selectionStart, calloutRes.selectionEnd)).toBe(
      "核心提示或补充说明…",
    );
  });

  it("continues and exits unordered, ordered, todo, and quote lines on smart Enter", () => {
    // Unordered list continuation
    expect(handleSmartEnter("- 第一项", 5, 5)?.nextValue).toBe("- 第一项\n- ");

    // Todo list resets checked state on next line
    expect(handleSmartEnter("  * [x] 已完成项", 12, 12)?.nextValue).toBe(
      "  * [x] 已完成项\n  * [ ] ",
    );

    // Ordered list auto-increments
    expect(handleSmartEnter("3. 第三点", 6, 6)?.nextValue).toBe("3. 第三点\n4. ");

    // Empty list marker clears the marker cleanly
    expect(handleSmartEnter("第一行\n- ", 6, 6)).toEqual({
      nextValue: "第一行\n",
      selectionStart: 4,
      selectionEnd: 4,
    });
    expect(handleSmartEnter("- [ ] ", 6, 6)).toEqual({
      nextValue: "",
      selectionStart: 0,
      selectionEnd: 0,
    });

    // Plain prose returns null
    expect(handleSmartEnter("普通文本", 4, 4)).toBeNull();
  });

  it("indents and outdents single-line and multiline selections via smart Tab", () => {
    const indentLine = handleSmartTab("- 列表项", 0, 0, false);
    expect(indentLine.nextValue).toBe("  - 列表项");
    expect(indentLine.selectionStart).toBe(2);

    const indentMulti = handleSmartTab("a\nb\nc", 0, 5, false);
    expect(indentMulti.nextValue).toBe("  a\n  b\n  c");

    const outdentMulti = handleSmartTab("  a\n  b\nc", 0, 9, true);
    expect(outdentMulti.nextValue).toBe("a\nb\nc");
  });

  it("extracts headings while ignoring fenced code blocks and computes accurate stats & tags", () => {
    const md = [
      "# 第一章",
      "",
      "```bash",
      "# 这不是标题只是注释",
      "## 也不是标题",
      "```",
      "",
      "## 第二节",
      "### 细节 1",
    ].join("\n");

    const headings = extractMarkdownHeadings(md);
    expect(headings).toEqual([
      { lineNumber: 1, level: 1, text: "第一章", charOffset: 0 },
      { lineNumber: 8, level: 2, text: "第二节", charOffset: md.indexOf("## 第二节") },
      { lineNumber: 9, level: 3, text: "细节 1", charOffset: md.indexOf("### 细节 1") },
    ]);

    expect(computeDocumentStats("")).toEqual({
      words: 0,
      chars: 0,
      lines: 1,
      readingMinutes: 0,
    });
    expect(computeDocumentStats("个人工作台 Next.js app\n第二行")).toEqual({
      words: 10, // 8 CJK chars + 2 Latin words ("Next.js", "app")
      chars: 18, // 5 + 7 + 3 + 3 non-whitespace chars
      lines: 2,
      readingMinutes: 1,
    });

    expect(normalizeDocTag("  #底层逻辑 ")).toBe("底层逻辑");
    expect(normalizeDocTag("work flow")).toBe("work-flow");
  });
});
