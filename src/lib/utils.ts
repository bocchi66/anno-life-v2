import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatMinutes(min?: number | null): string {
  if (!min || min <= 0) return "—";
  const hours = min / 60;
  if (hours >= 1) {
    const h = Math.floor(hours);
    const m = Math.round(min % 60);
    return m > 0 ? `${h} 小时 ${m} 分` : `${h} 小时`;
  }
  return `${Math.round(min)} 分钟`;
}

export function formatHours(min?: number | null): string {
  if (!min || min <= 0) return "0h";
  const h = min / 60;
  if (h >= 100) return `${Math.round(h)}h`;
  return `${h.toFixed(1).replace(/\.0$/, "")}h`;
}

export function formatDate(value?: string | Date | null): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
}

/**
 * Normalize a DATE value from either driver (PGlite returns strings,
 * node-postgres may return Date objects) to a yyyy-mm-dd input value.
 */
export function toDateOnly(value?: string | Date | null): string {
  if (!value) return "";
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (
      trimmed.length >= 10 &&
      trimmed[4] === "-" &&
      trimmed[7] === "-" &&
      trimmed.slice(0, 4) >= "1900" &&
      trimmed.slice(0, 4) <= "2999"
    ) {
      const m = trimmed.slice(5, 7);
      const d = trimmed.slice(8, 10);
      if (m >= "01" && m <= "12" && d >= "01" && d <= "31") {
        return `${trimmed.slice(0, 4)}-${m}-${d}`;
      }
    }
    const match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(trimmed);
    if (match) {
      const [, year, month, day] = match;
      return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    }
  }
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatRelative(value?: string | Date | null): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "刚刚";
  if (mins < 60) return `${mins} 分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  return formatDate(d);
}

export function todayISO(): string {
  const d = new Date();
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tz).toISOString().slice(0, 10);
}

export function yearOf(value?: string | Date | null): number | null {
  if (!value) return null;
  const d = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(d.getTime()) ? null : d.getFullYear();
}

export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

export function initials(name: string) {
  return name.trim().slice(0, 2).toUpperCase();
}

export function safeJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

/** Allow only same-origin relative paths for post-login redirects. */
export function safeNextPath(next?: string | null): string {
  if (!next) return "/";
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  return next;
}
