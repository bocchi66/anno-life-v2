import { describe, expect, it } from "vitest";
import { insertMarkdownImagesAtCursor } from "./markdown-images";

describe("markdown-images cursor insertion helper", () => {
  it("inserts single and multiple images cleanly into empty, inline, and selected text", () => {
    const img1 = { filename: "shot.png", url: "/api/uploads/111" };
    const img2 = { filename: "board[2]\n.jpg", url: "/api/uploads/222" };

    // Empty editor
    const resEmpty = insertMarkdownImagesAtCursor("", 0, 0, [img1]);
    expect(resEmpty.nextValue).toBe("![shot.png](/api/uploads/111)");
    expect(resEmpty.nextCursor).toBe(resEmpty.nextValue.length);

    // Inline insertion adds leading & trailing newlines automatically
    const resMid = insertMarkdownImagesAtCursor("beforeafter", 6, 6, [img1]);
    expect(resMid.nextValue).toBe("before\n![shot.png](/api/uploads/111)\nafter");
    expect(resMid.nextCursor).toBe("before\n![shot.png](/api/uploads/111)\n".length);

    // End of line already ending with newline skips duplicate leading newline
    const resEndNl = insertMarkdownImagesAtCursor("line1\n", 6, 6, [img1, img2]);
    expect(resEndNl.nextValue).toBe(
      "line1\n![shot.png](/api/uploads/111)\n![board 2 .jpg](/api/uploads/222)",
    );

    // Replaces selected range cleanly
    const resReplace = insertMarkdownImagesAtCursor("hello [placeholder] world", 6, 19, [img1]);
    expect(resReplace.nextValue).toBe("hello \n![shot.png](/api/uploads/111)\n world");

    // Empty images list is a no-op
    const resNoop = insertMarkdownImagesAtCursor("abc", 1, 2, []);
    expect(resNoop).toEqual({ nextValue: "abc", nextCursor: 2 });
  });
});
