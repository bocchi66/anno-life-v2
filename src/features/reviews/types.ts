import type {
  PeriodicReview,
  ReviewMetricsSnapshot,
  ReviewPeriodType,
} from "@/db/schema";
import { toDateOnly } from "@/lib/utils";

export interface PeriodicReviewItem {
  id: string;
  periodType: ReviewPeriodType;
  periodKey: string;
  startDate: string;
  endDate: string;
  title: string;
  highlights: string | null;
  challenges: string | null;
  nextFocus: string | null;
  summaryMd: string;
  metricsSnapshot: ReviewMetricsSnapshot | null;
  rating: number | null;
  createdAt: string;
  updatedAt: string;
}

export function serializePeriodicReview(row: PeriodicReview): PeriodicReviewItem {
  return {
    id: row.id,
    periodType: row.periodType,
    periodKey: row.periodKey,
    startDate: toDateOnly(row.startDate),
    endDate: toDateOnly(row.endDate),
    title: row.title,
    highlights: row.highlights,
    challenges: row.challenges,
    nextFocus: row.nextFocus,
    summaryMd: row.summaryMd,
    metricsSnapshot: row.metricsSnapshot ?? null,
    rating: row.rating ?? null,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export const PERIOD_TYPE_META: Record<
  ReviewPeriodType,
  { label: string; short: string; placeholder: string; toneClass: string }
> = {
  weekly: {
    label: "周度复盘",
    short: "本周",
    placeholder: "2026-W52",
    toneClass:
      "border-[var(--primitive-info-border)] bg-[var(--primitive-info-surface)] text-[var(--apple-blue)]",
  },
  monthly: {
    label: "月度复盘",
    short: "本月",
    placeholder: "2026-12",
    toneClass:
      "border-[var(--primitive-success-border)] bg-[var(--primitive-success-surface)] text-[var(--primitive-success)]",
  },
  quarterly: {
    label: "季度复盘",
    short: "本季",
    placeholder: "2026-Q4",
    toneClass:
      "border-[var(--primitive-warning-border)] bg-[var(--primitive-warning-surface)] text-[var(--apple-orange)]",
  },
  yearly: {
    label: "年度复盘",
    short: "今年",
    placeholder: "2026",
    toneClass: "border-line bg-surface-2 text-ink",
  },
};

export function suggestPeriodKey(periodType: ReviewPeriodType, refYmd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(refYmd);
  const year = m ? Number(m[1]) : new Date().getFullYear();
  const month = m ? Number(m[2]) : new Date().getMonth() + 1;
  const day = m ? Number(m[3]) : new Date().getDate();
  const pad2 = (n: number) => String(n).padStart(2, "0");

  if (periodType === "weekly") {
    const dt = new Date(Date.UTC(year, month - 1, day));
    const monOffset = (dt.getUTCDay() + 6) % 7;
    const thu = new Date(dt.getTime() + (3 - monOffset) * 86_400_000);
    const isoYear = thu.getUTCFullYear();
    const jan4 = new Date(Date.UTC(isoYear, 0, 4));
    const jan4Offset = (jan4.getUTCDay() + 6) % 7;
    const jan4Thu = new Date(jan4.getTime() + (3 - jan4Offset) * 86_400_000);
    const week = 1 + Math.round((thu.getTime() - jan4Thu.getTime()) / (7 * 86_400_000));
    return `${isoYear}-W${pad2(week)}`;
  }
  if (periodType === "monthly") {
    return `${year}-${pad2(month)}`;
  }
  if (periodType === "quarterly") {
    return `${year}-Q${Math.floor((month - 1) / 3) + 1}`;
  }
  return String(year);
}
