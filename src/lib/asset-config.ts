export type AssetStatusTone = "green" | "orange" | "blue" | "purple" | "red" | "gray";

export interface AssetKindOption {
  value: string;
  label: string;
}

export interface AssetStatusOption {
  value: string;
  label: string;
  tone: AssetStatusTone;
  countsAsActive: boolean;
}

export interface AssetConfig {
  kinds: AssetKindOption[];
  categories: string[];
  statuses: AssetStatusOption[];
}

export const ASSET_STATUS_TONE_KEYS = [
  "green",
  "orange",
  "blue",
  "purple",
  "red",
  "gray",
] as const;

export const ASSET_STATUS_TONE_META: Record<
  AssetStatusTone,
  { label: string; dotClass: string; toneClass: string }
> = {
  green: {
    label: "生机绿",
    dotClass: "bg-[var(--apple-green)]",
    toneClass:
      "border-[var(--primitive-success-border)] bg-[var(--primitive-success-surface)] text-[var(--primitive-success)]",
  },
  orange: {
    label: "琥珀橙",
    dotClass: "bg-[var(--apple-orange)]",
    toneClass:
      "border-[var(--primitive-warning-border)] bg-[var(--primitive-warning-surface)] text-[var(--apple-orange)]",
  },
  blue: {
    label: "晴空蓝",
    dotClass: "bg-[var(--apple-blue)]",
    toneClass:
      "border-[var(--primitive-info-border)] bg-[var(--primitive-info-surface)] text-[var(--accent)]",
  },
  purple: {
    label: "薰衣紫",
    dotClass: "bg-[var(--apple-purple)]",
    toneClass:
      "border-purple-500/35 bg-purple-500/12 text-purple-700 dark:border-purple-400/35 dark:bg-purple-400/15 dark:text-purple-200",
  },
  red: {
    label: "珊瑚红",
    dotClass: "bg-[var(--apple-red)]",
    toneClass:
      "border-[var(--primitive-destructive-border)] bg-[var(--primitive-destructive-surface)] text-[var(--apple-red)]",
  },
  gray: {
    label: "云雾灰",
    dotClass: "bg-zinc-400",
    toneClass: "border-line bg-surface-2 text-muted",
  },
};

export const DEFAULT_ASSET_KINDS: AssetKindOption[] = [
  { value: "long_term", label: "长期耐用品" },
  { value: "short_term", label: "短期消耗/订阅" },
];

export const DEFAULT_ASSET_CATEGORIES = [
  "数码硬件",
  "外设配件",
  "家用电器",
  "家具家居",
  "摄影器材",
  "户外运动",
  "软件订阅",
  "日常消耗",
  "其他",
] as const;

export const DEFAULT_ASSET_STATUSES: AssetStatusOption[] = [
  { value: "in_use", label: "在役中", tone: "green", countsAsActive: true },
  { value: "idle", label: "闲置中", tone: "orange", countsAsActive: true },
  { value: "retired", label: "已退役", tone: "gray", countsAsActive: false },
  { value: "sold", label: "已转手", tone: "blue", countsAsActive: false },
];

export const DEFAULT_ASSET_CONFIG: AssetConfig = {
  kinds: DEFAULT_ASSET_KINDS.map((k) => ({ ...k })),
  categories: [...DEFAULT_ASSET_CATEGORIES],
  statuses: DEFAULT_ASSET_STATUSES.map((s) => ({ ...s })),
};

const VALID_TONES = new Set<string>(ASSET_STATUS_TONE_KEYS);

function normalizeTone(raw: unknown, fallback: AssetStatusTone = "gray"): AssetStatusTone {
  return typeof raw === "string" && VALID_TONES.has(raw) ? (raw as AssetStatusTone) : fallback;
}

export function normalizeAssetConfig(raw: unknown): AssetConfig {
  if (!raw || typeof raw !== "object") {
    return {
      kinds: DEFAULT_ASSET_KINDS.map((k) => ({ ...k })),
      categories: [...DEFAULT_ASSET_CATEGORIES],
      statuses: DEFAULT_ASSET_STATUSES.map((s) => ({ ...s })),
    };
  }

  const obj = raw as Record<string, unknown>;

  // Kinds
  const seenKinds = new Set<string>();
  const kinds: AssetKindOption[] = [];
  if (Array.isArray(obj.kinds)) {
    for (const entry of obj.kinds) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as Record<string, unknown>;
      const value = typeof e.value === "string" ? e.value.trim().slice(0, 40) : "";
      const label = typeof e.label === "string" ? e.label.trim().slice(0, 40) : "";
      if (!value || !label || seenKinds.has(value)) continue;
      seenKinds.add(value);
      kinds.push({ value, label });
      if (kinds.length >= 40) break;
    }
  }

  // Categories
  const seenCats = new Set<string>();
  const categories: string[] = [];
  if (Array.isArray(obj.categories)) {
    for (const entry of obj.categories) {
      if (typeof entry !== "string") continue;
      const trimmed = entry.trim().slice(0, 40);
      if (!trimmed || seenCats.has(trimmed)) continue;
      seenCats.add(trimmed);
      categories.push(trimmed);
      if (categories.length >= 60) break;
    }
  }

  // Statuses
  const seenStatuses = new Set<string>();
  const statuses: AssetStatusOption[] = [];
  if (Array.isArray(obj.statuses)) {
    for (const entry of obj.statuses) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as Record<string, unknown>;
      const value = typeof e.value === "string" ? e.value.trim().slice(0, 40) : "";
      const label = typeof e.label === "string" ? e.label.trim().slice(0, 40) : "";
      if (!value || !label || seenStatuses.has(value)) continue;
      seenStatuses.add(value);
      statuses.push({
        value,
        label,
        tone: normalizeTone(e.tone, "gray"),
        countsAsActive: typeof e.countsAsActive === "boolean" ? e.countsAsActive : true,
      });
      if (statuses.length >= 40) break;
    }
  }

  return {
    kinds: kinds.length > 0 ? kinds : DEFAULT_ASSET_KINDS.map((k) => ({ ...k })),
    categories: categories.length > 0 ? categories : [...DEFAULT_ASSET_CATEGORIES],
    statuses: statuses.length > 0 ? statuses : DEFAULT_ASSET_STATUSES.map((s) => ({ ...s })),
  };
}

export function parseAssetConfig(raw: unknown): AssetConfig {
  if (raw === null || raw === undefined || raw === "") {
    return normalizeAssetConfig(null);
  }
  if (typeof raw === "string") {
    try {
      return normalizeAssetConfig(JSON.parse(raw));
    } catch {
      return normalizeAssetConfig(null);
    }
  }
  return normalizeAssetConfig(raw);
}

export function serializeAssetConfig(config: AssetConfig): string {
  return JSON.stringify(normalizeAssetConfig(config));
}

export function resolveAssetKindLabel(kindValue: string, config: AssetConfig): string {
  const found = config.kinds.find((k) => k.value === kindValue);
  if (found) return found.label;
  const builtin = DEFAULT_ASSET_KINDS.find((k) => k.value === kindValue);
  return builtin ? builtin.label : kindValue;
}

export function resolveAssetStatusOption(
  statusValue: string,
  config: AssetConfig,
): AssetStatusOption & { toneClass: string } {
  const found =
    config.statuses.find((s) => s.value === statusValue) ??
    DEFAULT_ASSET_STATUSES.find((s) => s.value === statusValue);
  if (found) {
    const toneMeta = ASSET_STATUS_TONE_META[found.tone] ?? ASSET_STATUS_TONE_META.gray;
    return { ...found, toneClass: toneMeta.toneClass };
  }
  return {
    value: statusValue,
    label: statusValue,
    tone: "gray",
    countsAsActive: false,
    toneClass: ASSET_STATUS_TONE_META.gray.toneClass,
  };
}
