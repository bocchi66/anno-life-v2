import { cn } from "@/lib/utils";

interface DayData {
  date: string;
  count: number;
  minutes: number;
}

function iso(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function ActivityHeatmap({
  year,
  data,
  compact = false,
}: {
  year: number;
  data: DayData[];
  compact?: boolean;
}) {
  const map = new Map(data.map((day) => [day.date, day]));
  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year + 1, 0, 1));
  // Align to Monday
  const startDay = (start.getUTCDay() + 6) % 7;
  const cells: Array<DayData & { empty?: boolean; date: string }> = [];
  for (let i = 0; i < startDay; i += 1) cells.push({ date: "", count: 0, minutes: 0, empty: true });

  const max = Math.max(1, ...data.map((day) => day.count));
  for (let d = new Date(start); d < end; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = iso(d);
    const found = map.get(key);
    cells.push({ date: key, count: found?.count ?? 0, minutes: found?.minutes ?? 0 });
  }

  const weeks = Math.ceil(cells.length / 7);
  const cell = compact ? 9 : 11;
  const gap = 3;
  const monthLabels: Array<{ label: string; column: number }> = [];
  let lastMonth = -1;
  cells.forEach((day, index) => {
    if (!day.date) return;
    const month = Number(day.date.slice(5, 7));
    if (month !== lastMonth) {
      lastMonth = month;
      monthLabels.push({ label: `${month}月`, column: Math.floor(index / 7) });
    }
  });

  return (
    <div className="w-full overflow-x-auto">
      <div className="inline-flex min-w-full flex-col gap-1">
        <div className="relative h-4" style={{ width: weeks * (cell + gap) }}>
          {monthLabels.map((month) => (
            <span
              key={`${month.label}-${month.column}`}
              className="absolute top-0 font-mono text-[11px] text-muted/75"
              style={{ left: month.column * (cell + gap) }}
            >
              {month.label}
            </span>
          ))}
        </div>
        <div
          className="grid gap-[3px]"
          style={{
            gridTemplateRows: `repeat(7, ${cell}px)`,
            gridAutoFlow: "column",
            gridAutoColumns: `${cell}px`,
          }}
        >
          {cells.map((day, index) => {
            const level =
              day.empty || !day.count
                ? 0
                : Math.min(4, Math.max(1, Math.ceil((day.count / max) * 4)));
            return (
              <div
                key={`${day.date}-${index}`}
                title={
                  day.empty
                    ? undefined
                    : `${day.date} · ${day.count} 次记录${day.minutes ? ` · ${day.minutes} 分钟` : ""}`
                }
                className={cn(
                  "rounded-[2px]",
                  day.empty ? "bg-transparent" : "bg-surface-3",
                  !day.empty && "transition-colors",
                )}
                style={
                  level
                    ? {
                        backgroundColor: `color-mix(in srgb, var(--section) ${18 + level * 20}%, var(--surface-3))`,
                      }
                    : undefined
                }
              />
            );
          })}
        </div>
        <div className="mt-2 flex items-center justify-end gap-1.5 font-mono text-[11px] text-muted/75">
          <span>少</span>
          {[0, 1, 2, 3, 4].map((level) => (
            <span
              key={level}
              className="size-[9px] rounded-[2px] bg-surface-3"
              style={
                level
                  ? { backgroundColor: `color-mix(in srgb, var(--section) ${18 + level * 20}%, var(--surface-3))` }
                  : undefined
              }
            />
          ))}
          <span>多</span>
        </div>
      </div>
    </div>
  );
}
