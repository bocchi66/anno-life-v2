import { describe, expect, it } from "vitest";
import { classifyBookType, isComicSubject } from "./comic";

describe("isComicSubject", () => {
  it("detects comic categories and subjects", () => {
    expect(isComicSubject(["Comics & Graphic Novels"])).toBe(true);
    expect(isComicSubject(["Graphic novels"])).toBe(true);
    expect(isComicSubject(["Manga"])).toBe(true);
    expect(isComicSubject(["漫画"])).toBe(true);
    expect(isComicSubject(["漫畫"])).toBe(true);
    expect(isComicSubject(["Chinese Manhua"])).toBe(true);
    expect(isComicSubject(["gRaPhIc NoVeL"])).toBe(true);
  });

  it("does not classify ordinary books", () => {
    expect(isComicSubject(["Fiction", "Fantasy"])).toBe(false);
    expect(isComicSubject([])).toBe(false);
    expect(isComicSubject(null)).toBe(false);
  });
});

describe("classifyBookType", () => {
  it("classifies comics, light novels, essays, knowledge, and novels correctly", () => {
    expect(classifyBookType(["Comics & Graphic Novels"])).toBe("comic");
    expect(classifyBookType(["轻小说"])).toBe("light_novel");
    expect(classifyBookType(["Light Novel", "Fantasy"])).toBe("light_novel");
    expect(classifyBookType(["散文随笔"])).toBe("essay");
    expect(classifyBookType(["Poetry", "American"])).toBe("essay");
    expect(classifyBookType(["History"])).toBe("knowledge");
    expect(classifyBookType(["Computers", "Programming"])).toBe("knowledge");
    expect(classifyBookType(["Science Fiction"])).toBe("book");
    expect(classifyBookType(["Fiction", "Fantasy"])).toBe("book");
    expect(classifyBookType([])).toBe("book");
    expect(classifyBookType(null)).toBe("book");
  });
});
