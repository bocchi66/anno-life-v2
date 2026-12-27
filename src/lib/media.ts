import type { EntryStatus, MediaType } from "@/db/schema";

export type SectionKey = "games" | "movies" | "anime" | "books";

export interface SectionConfig {
  key: SectionKey;
  label: string;
  singular: string;
  href: string;
  types: MediaType[];
  statuses: EntryStatus[];
  statusLabels: Record<string, string>;
  progressLabel: string;
  unitLabel: string;
  description: string;
}

const VIDEO_STATUS: EntryStatus[] = ["planned", "in_progress", "completed", "on_hold", "dropped"];

export const SECTIONS: Record<SectionKey, SectionConfig> = {
  games: {
    key: "games",
    label: "游戏",
    singular: "游戏",
    href: "/archive/games",
    types: ["game"],
    statuses: ["planned", "in_progress", "long_term", "completed", "dropped"],
    statusLabels: {
      planned: "待玩",
      in_progress: "在玩",
      long_term: "长期玩",
      completed: "已通关",
      dropped: "弃坑",
    },
    progressLabel: "成就",
    unitLabel: "个",
    description: "累计时长、通关情况与成就进度",
  },
  movies: {
    key: "movies",
    label: "影视",
    singular: "影视",
    href: "/archive/movies",
    types: ["movie", "tv", "documentary"],
    statuses: VIDEO_STATUS,
    statusLabels: {
      planned: "想看",
      in_progress: "在看",
      completed: "看过",
      on_hold: "搁置",
      dropped: "弃了",
    },
    progressLabel: "集数",
    unitLabel: "集",
    description: "电影、剧集与纪录片，逐集打卡与观看日志",
  },
  anime: {
    key: "anime",
    label: "动漫",
    singular: "动漫",
    href: "/archive/anime",
    types: ["anime_series", "anime_movie"],
    statuses: VIDEO_STATUS,
    statusLabels: {
      planned: "想看",
      in_progress: "在看",
      completed: "看过",
      on_hold: "搁置",
      dropped: "弃了",
    },
    progressLabel: "集数",
    unitLabel: "集",
    description: "当季追番、集数进度与制作信息",
  },
  books: {
    key: "books",
    label: "书籍",
    singular: "书籍",
    href: "/archive/books",
    types: ["book", "light_novel", "essay", "knowledge", "comic"],
    statuses: VIDEO_STATUS,
    statusLabels: {
      planned: "想读",
      in_progress: "在读",
      completed: "读过",
      on_hold: "搁置",
      dropped: "弃读",
    },
    progressLabel: "页码",
    unitLabel: "页",
    description: "小说、轻小说、散文、知识与漫画，阅读进度、阅读计时与笔记摘抄",
  },
};

export const SECTION_LIST = Object.values(SECTIONS);

export const SECTION_ACCENT: Record<SectionKey, string> = {
  games: "#7ba7ff",
  movies: "#ff8a72",
  anime: "#f78ac6",
  books: "#86d99a",
};

export const CHART_COLORS = ["#7ba7ff", "#ff8a72", "#f78ac6", "#86d99a", "#d9b978", "#a78bfa"];

export const TYPE_META: Record<
  MediaType,
  { label: string; section: SectionKey; short: string }
> = {
  game: { label: "游戏", section: "games", short: "GAME" },
  movie: { label: "电影", section: "movies", short: "MOVIE" },
  tv: { label: "电视剧", section: "movies", short: "TV" },
  documentary: { label: "纪录片", section: "movies", short: "DOC" },
  anime_series: { label: "动画剧集", section: "anime", short: "ANIME" },
  anime_movie: { label: "动画电影", section: "anime", short: "ANIME" },
  book: { label: "小说", section: "books", short: "NOVEL" },
  light_novel: { label: "轻小说", section: "books", short: "LN" },
  essay: { label: "散文", section: "books", short: "ESSAY" },
  knowledge: { label: "知识", section: "books", short: "KNOW" },
  comic: { label: "漫画", section: "books", short: "COMIC" },
};

export function sectionOf(type: MediaType): SectionConfig {
  return SECTIONS[TYPE_META[type].section];
}

export function sectionForRoute(route: string): SectionConfig | undefined {
  const normalized = route.replace(/^\/archive/, "").replace(/^\//, "");
  return (SECTION_LIST as SectionConfig[]).find(
    (s) => s.key === normalized || s.href === route || s.href === `/archive/${normalized}`,
  );
}

export const MEDIA_TYPES: MediaType[] = [
  "game",
  "movie",
  "tv",
  "documentary",
  "anime_series",
  "anime_movie",
  "book",
  "light_novel",
  "essay",
  "knowledge",
  "comic",
];

export function isBookType(type: MediaType): boolean {
  return (
    type === "book" ||
    type === "light_novel" ||
    type === "essay" ||
    type === "knowledge" ||
    type === "comic"
  );
}

export function statusLabel(type: MediaType, status: EntryStatus): string {
  const section = sectionOf(type);
  return section.statusLabels[status] ?? status;
}

export function isGame(type: MediaType) {
  return type === "game";
}

export function statusTone(status: EntryStatus): string {
  switch (status) {
    case "in_progress":
      return "text-sky-700 border-sky-600/30 bg-sky-500/10 dark:text-sky-300 dark:border-sky-400/30 dark:bg-sky-400/10";
    case "long_term":
      return "text-violet-700 border-violet-600/30 bg-violet-500/10 dark:text-violet-300 dark:border-violet-400/30 dark:bg-violet-400/10";
    case "completed":
      return "text-emerald-700 border-emerald-600/30 bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-400/30 dark:bg-emerald-400/10";
    case "wishlist":
    case "planned":
      return "text-amber-800 border-amber-700/30 bg-amber-500/10 dark:text-amber-200/90 dark:border-amber-300/25 dark:bg-amber-300/10";
    case "on_hold":
      return "text-zinc-600 border-zinc-500/30 bg-zinc-500/10 dark:text-zinc-300 dark:border-zinc-400/25 dark:bg-zinc-400/10";
    case "dropped":
      return "text-rose-700 border-rose-600/30 bg-rose-500/10 dark:text-rose-300 dark:border-rose-400/30 dark:bg-rose-400/10";
    default:
      return "text-zinc-600 border-zinc-500/30 bg-zinc-500/10 dark:text-zinc-300 dark:border-zinc-400/25 dark:bg-zinc-400/10";
  }
}

export function ratingStars(rating?: string | number | null): string {
  if (rating === null || rating === undefined || rating === "") return "—";
  const n = Number(rating);
  if (Number.isNaN(n)) return "—";
  return n.toFixed(1);
}

export function entryDetailHref(section: SectionKey, id: string) {
  return `/archive/${section}/${id}`;
}
