/** Minimal RFC4180-ish CSV parser (quotes, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char === "\r") {
      // ignore
    } else {
      field += char;
    }
  }

  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

export function toCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const escape = (value: string | number | null | undefined) => {
    const text = value === null || value === undefined ? "" : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [headers.map(escape).join(","), ...rows.map((row) => row.map(escape).join(","))].join("\r\n");
}

export const ANONLIFE_HEADERS = [
  "type",
  "title",
  "original_title",
  "year",
  "status",
  "rating",
  "progress",
  "progress_total",
  "total_time_min",
  "started_at",
  "finished_at",
  "platform",
  "private_note",
];

const TYPE_ALIASES: Record<string, string> = {
  game: "game",
  games: "game",
  游戏: "game",
  movie: "movie",
  film: "movie",
  电影: "movie",
  tv: "tv",
  series: "tv",
  电视剧: "tv",
  剧集: "tv",
  documentary: "documentary",
  纪录片: "documentary",
  anime: "anime_series",
  anime_series: "anime_series",
  动漫: "anime_series",
  动画: "anime_series",
  anime_movie: "anime_movie",
  剧场版: "anime_movie",
  book: "book",
  novel: "book",
  书籍: "book",
  书: "book",
  小说: "book",
  light_novel: "light_novel",
  轻小说: "light_novel",
  輕小說: "light_novel",
  ln: "light_novel",
  essay: "essay",
  散文: "essay",
  随笔: "essay",
  knowledge: "knowledge",
  知识: "knowledge",
  非虚构: "knowledge",
  科普: "knowledge",
  comic: "comic",
  漫画: "comic",
};

const STATUS_ALIASES: Record<string, string> = {
  wishlist: "wishlist",
  想玩: "wishlist",
  planned: "planned",
  backlog: "planned",
  想看: "planned",
  想读: "planned",
  待玩: "planned",
  toread: "planned",
  "to-read": "planned",
  "to read": "planned",
  in_progress: "in_progress",
  playing: "in_progress",
  watching: "in_progress",
  reading: "in_progress",
  "currently-reading": "in_progress",
  在看: "in_progress",
  在读: "in_progress",
  在玩: "in_progress",
  completed: "completed",
  complete: "completed",
  finished: "completed",
  read: "completed",
  看过: "completed",
  读过: "completed",
  已通关: "completed",
  "on_hold": "on_hold",
  "on-hold": "on_hold",
  paused: "on_hold",
  搁置: "on_hold",
  long_term: "long_term",
  "long-term": "long_term",
  长期玩: "long_term",
  ongoing: "long_term",
  dropped: "dropped",
  abandoned: "dropped",
  弃坑: "dropped",
  弃了: "dropped",
  弃读: "dropped",
};

export function normalizeType(value: string): string | null {
  return TYPE_ALIASES[value.trim().toLowerCase()] ?? null;
}

export function normalizeStatus(value: string): string | null {
  return STATUS_ALIASES[value.trim().toLowerCase()] ?? null;
}
