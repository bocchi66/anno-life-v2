const COMIC_RE = /(comic|graphic novel|manga|manhua|漫画|漫畫)/i;
const LIGHT_NOVEL_RE =
  /(light novel|轻小说|輕小說|ラノベ|电击文库|電擊文庫|角川文库|角川文庫|MF文库|MF文庫|GA文库|GA文庫|富士见文库|富士見文庫)/i;
const ESSAY_RE = /(essay|prose|poetry|poem|diary|memoir|travelogue|散文|随笔|隨筆|杂文|雜文|诗歌|詩歌|诗集|詩集|游记|遊記|日记|日記|书信|書信)/i;
const KNOWLEDGE_RE =
  /(nonfiction|non-fiction|history|biography|autobiography|philosophy|psychology|sociology|social science|economics|business|management|finance|political|law|science(?!\s*fiction)|mathematics|physics|computer|programming|technology|engineering|architecture|design|education|self-help|health|medical|cooking|religion|reference|历史|歷史|传记|傳記|哲学|哲學|心理|社会|社會|经济|經濟|商业|商業|管理|金融|政治|法律|科学|科學|科普|数学|數學|物理|计算机|計算機|编程|編程|技术|技術|设计|設計|建筑|建築|教育|医学|醫學|知识|知識|非虚构|非虛構|工具书|工具書|教材|百科)/i;

export type BookCategoryType = "book" | "light_novel" | "essay" | "knowledge" | "comic";

/** Google Books categories and Open Library subjects use these labels. */
export function isComicSubject(values?: string[] | null): boolean {
  return (values ?? []).some((value) => COMIC_RE.test(value));
}

/** Classify a book work into comic / light_novel / essay / knowledge / book (novel) from its categories/subjects. */
export function classifyBookType(values?: string[] | null): BookCategoryType {
  if (!values?.length) return "book";
  if (isComicSubject(values)) return "comic";
  if (values.some((value) => LIGHT_NOVEL_RE.test(value))) return "light_novel";
  if (values.some((value) => ESSAY_RE.test(value))) return "essay";
  if (values.some((value) => KNOWLEDGE_RE.test(value))) return "knowledge";
  return "book";
}
