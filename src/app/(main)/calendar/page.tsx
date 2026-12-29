import type { Metadata } from "next";
import { LifeCalendarWorkspace } from "@/features/calendar/life-calendar-workspace";
import { isValidMonthKey } from "@/features/calendar/types";
import { getLifeCalendarMonth } from "@/lib/life-calendar";
import { getLifeCalendarPrefs } from "@/lib/settings";

export const metadata: Metadata = { title: "人生日历" };
export const dynamic = "force-dynamic";

export default async function LifeCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const { month } = await searchParams;
  const targetMonth = month && isValidMonthKey(month) ? month : undefined;
  const [payload, prefs] = await Promise.all([
    getLifeCalendarMonth(targetMonth),
    getLifeCalendarPrefs(),
  ]);

  return <LifeCalendarWorkspace initialPayload={payload} initialPrefs={prefs} />;
}
