export const DEFAULT_DOC_CATEGORIES = [
  "底层逻辑",
  "自我认知",
  "里程碑",
  "心愿梦想",
  "知识笔记",
] as const;

export const FALLBACK_DOC_CATEGORY = "知识笔记";
export const MAX_DOC_CATEGORIES = 40;

/**
 * Normalize a single long-document category name (trimmed, non-empty, <= 24 chars).
 */
export function normalizeDocCategoryName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  return trimmed.slice(0, 24);
}

/**
 * Deduplicate and sanitize an arbitrary category list, falling back to `DEFAULT_DOC_CATEGORIES`.
 */
export function normalizeDocCategoryList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...DEFAULT_DOC_CATEGORIES];
  const seen = new Set<string>();
  const result: string[] = [];

  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const name = normalizeDocCategoryName(entry);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    result.push(name);
    if (result.length >= MAX_DOC_CATEGORIES) break;
  }

  return result.length > 0 ? result : [...DEFAULT_DOC_CATEGORIES];
}

/**
 * Parse stored `docs.categories` setting (JSON string or string array).
 */
export function parseDocCategories(raw: unknown): string[] {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [...DEFAULT_DOC_CATEGORIES];
    try {
      return normalizeDocCategoryList(JSON.parse(trimmed));
    } catch {
      return [...DEFAULT_DOC_CATEGORIES];
    }
  }
  return normalizeDocCategoryList(raw);
}

/**
 * Pick a safe fallback category after removing one from the list.
 */
export function resolveFallbackDocCategory(remaining: string[], preferred?: string): string {
  const pref = preferred ? normalizeDocCategoryName(preferred) : "";
  if (pref && remaining.includes(pref)) return pref;
  if (remaining.includes(FALLBACK_DOC_CATEGORY)) return FALLBACK_DOC_CATEGORY;
  return remaining[0] ?? FALLBACK_DOC_CATEGORY;
}
