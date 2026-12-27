import { describe, expect, it } from "vitest";
import {
  entryDetailHref,
  isBookType,
  SECTION_LIST,
  SECTIONS,
  sectionForRoute,
  sectionOf,
  statusLabel,
  TYPE_META,
} from "./media";

describe("sections", () => {
  it("maps section routes under /archive/*", () => {
    expect(SECTIONS.games.href).toBe("/archive/games");
    expect(SECTIONS.movies.href).toBe("/archive/movies");
    expect(SECTIONS.anime.href).toBe("/archive/anime");
    expect(SECTIONS.books.href).toBe("/archive/books");
    expect(entryDetailHref("anime", "123")).toBe("/archive/anime/123");
    expect(sectionForRoute("games")?.key).toBe("games");
    expect(sectionForRoute("/archive/books")?.key).toBe("books");
  });

  it("covers every media type exactly once", () => {
    const assigned = SECTION_LIST.flatMap((section) => section.types);
    expect(new Set(assigned).size).toBe(assigned.length);
    expect(assigned.length).toBe(Object.keys(TYPE_META).length);
  });

  it("maps media types to their section", () => {
    expect(sectionOf("game").key).toBe("games");
    expect(sectionOf("documentary").key).toBe("movies");
    expect(sectionOf("anime_movie").key).toBe("anime");
    expect(sectionOf("book").key).toBe("books");
    expect(sectionOf("light_novel").key).toBe("books");
    expect(sectionOf("essay").key).toBe("books");
    expect(sectionOf("knowledge").key).toBe("books");
    expect(sectionOf("comic").key).toBe("books");
    expect(TYPE_META.book.label).toBe("小说");
    expect(TYPE_META.light_novel.label).toBe("轻小说");
    expect(TYPE_META.essay.label).toBe("散文");
    expect(TYPE_META.knowledge.label).toBe("知识");
    expect(TYPE_META.comic.label).toBe("漫画");
    expect(SECTIONS.books.types).toEqual(["book", "light_novel", "essay", "knowledge", "comic"]);
    expect(isBookType("book")).toBe(true);
    expect(isBookType("light_novel")).toBe(true);
    expect(isBookType("essay")).toBe(true);
    expect(isBookType("knowledge")).toBe(true);
    expect(isBookType("comic")).toBe(true);
    expect(isBookType("game")).toBe(false);
  });
});

describe("statusLabel", () => {
  it("uses board-specific wording", () => {
    expect(statusLabel("game", "long_term")).toBe("长期玩");
    expect(statusLabel("game", "completed")).toBe("已通关");
    expect(statusLabel("movie", "planned")).toBe("想看");
    expect(statusLabel("book", "in_progress")).toBe("在读");
    expect(statusLabel("anime_series", "dropped")).toBe("弃了");
  });

  it("exposes every status for each board", () => {
    for (const section of SECTION_LIST) {
      for (const status of section.statuses) {
        expect(section.statusLabels[status]).toBeTruthy();
      }
    }
    expect(SECTIONS.games.statuses).toContain("long_term");
    expect(SECTIONS.games.statuses).not.toContain("wishlist");
    expect(SECTIONS.games.statuses).not.toContain("on_hold");
    expect(SECTIONS.books.statuses).not.toContain("wishlist");
  });
});
