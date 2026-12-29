"use client";

import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import {
  CALENDAR_BAR_FONT_SIZE_PRESETS,
  CALENDAR_HEIGHT_PRESETS,
  CALENDAR_MAX_BAR_FONT_SIZE,
  CALENDAR_MAX_CELL_HEIGHT,
  CALENDAR_MAX_WIDTH_PERCENT,
  CALENDAR_MIN_BAR_FONT_SIZE,
  CALENDAR_MIN_CELL_HEIGHT,
  CALENDAR_MIN_WIDTH_PERCENT,
  CALENDAR_WIDTH_PRESETS,
  type CalendarColorBy,
  type CalendarStylePreset,
  type CalendarWeekStart,
  type TaskCalendarPrefs,
} from "@/lib/task-calendar-prefs";
import { cn } from "@/lib/utils";

const STYLE_PRESET_OPTIONS: ReadonlyArray<{ value: CalendarStylePreset; label: string }> = [
  { value: "classic", label: "经典网格" },
  { value: "notion", label: "Notion 极简" },
  { value: "weekend_tint", label: "周末区分" },
];

const COLOR_BY_OPTIONS: ReadonlyArray<{ value: CalendarColorBy; label: string }> = [
  { value: "priority", label: "按优先级" },
  { value: "category", label: "按分类标签" },
];

const WEEK_START_OPTIONS: ReadonlyArray<{ value: CalendarWeekStart; label: string }> = [
  { value: "monday", label: "周一" },
  { value: "sunday", label: "周日" },
];

export function CalendarPrefsPopover({
  prefs,
  saveState = "idle",
  onChange,
  onReset,
}: {
  prefs: TaskCalendarPrefs;
  saveState?: "idle" | "saving" | "saved";
  onChange: (patch: Partial<TaskCalendarPrefs>) => void;
  onReset: () => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" size="sm" variant="outline" aria-label="自定义日历">
          <SlidersHorizontal className="size-3.5" />
          <span className="hidden sm:inline">自定义</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        variant="form"
        align="end"
        sideOffset={8}
        className="max-h-[82vh] w-[340px] max-w-[92vw] overflow-y-auto p-4"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-line pb-2.5">
            <div>
              <p className="text-sm font-semibold text-ink">自定义日历视图</p>
              <p className="text-[11px] text-muted">实时预览并自动保存至个人配置</p>
            </div>
            {saveState !== "idle" ? (
              <span className="font-mono text-[11px] text-muted">
                {saveState === "saving" ? "保存中…" : "已保存"}
              </span>
            ) : null}
          </div>

          {/* 1 & 2: Toggles */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-ink">显示待办标签</p>
                <p className="text-[11px] text-muted">展示任务条末尾的分类小标签</p>
              </div>
              <Switch
                checked={prefs.showTaskTags}
                onCheckedChange={(checked) => onChange({ showTaskTags: checked })}
                aria-label="显示待办标签"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-ink">默认展开折叠事项</p>
                <p className="text-[11px] text-muted">月视图自动撑高行高显示全部任务</p>
              </div>
              <Switch
                checked={prefs.defaultExpandAll}
                onCheckedChange={(checked) => onChange({ defaultExpandAll: checked })}
                aria-label="默认展开折叠事项"
              />
            </div>
          </div>

          <div className="border-t border-line/70 pt-3 space-y-3">
            {/* Height */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-ink">日历高度</span>
                <span className="font-mono text-muted">{prefs.cellMinHeight}px</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {CALENDAR_HEIGHT_PRESETS.map((preset) => (
                  <PresetPill
                    key={preset.value}
                    active={prefs.cellMinHeight === preset.value}
                    onClick={() => onChange({ cellMinHeight: preset.value })}
                  >
                    {preset.label}
                  </PresetPill>
                ))}
              </div>
              <input
                type="range"
                min={CALENDAR_MIN_CELL_HEIGHT}
                max={CALENDAR_MAX_CELL_HEIGHT}
                step={4}
                value={prefs.cellMinHeight}
                onChange={(e) => onChange({ cellMinHeight: Number(e.target.value) })}
                aria-label="日历格高度"
                className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
              />
            </div>

            {/* Width */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-ink">日历宽度</span>
                <span className="font-mono text-muted">{prefs.widthPercent}%</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {CALENDAR_WIDTH_PRESETS.map((preset) => (
                  <PresetPill
                    key={preset.value}
                    active={prefs.widthPercent === preset.value}
                    onClick={() => onChange({ widthPercent: preset.value })}
                  >
                    {preset.label}
                  </PresetPill>
                ))}
              </div>
              <input
                type="range"
                min={CALENDAR_MIN_WIDTH_PERCENT}
                max={CALENDAR_MAX_WIDTH_PERCENT}
                step={2}
                value={prefs.widthPercent}
                onChange={(e) => onChange({ widthPercent: Number(e.target.value) })}
                aria-label="日历容器宽度"
                className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
              />
            </div>
          </div>

          <div className="border-t border-line/70 pt-3 space-y-3">
            {/* Grid style */}
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-ink">整体样式</span>
              <div className="grid grid-cols-3 gap-1.5">
                {STYLE_PRESET_OPTIONS.map((opt) => (
                  <PresetPill
                    key={opt.value}
                    active={prefs.stylePreset === opt.value}
                    onClick={() => onChange({ stylePreset: opt.value })}
                  >
                    {opt.label}
                  </PresetPill>
                ))}
              </div>
            </div>

            {/* Bar font size */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-ink">待办条字体大小</span>
                <span className="font-mono text-muted">{prefs.barFontSize}px</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {CALENDAR_BAR_FONT_SIZE_PRESETS.map((preset) => (
                  <PresetPill
                    key={preset.value}
                    active={prefs.barFontSize === preset.value}
                    onClick={() => onChange({ barFontSize: preset.value })}
                  >
                    {preset.label}
                  </PresetPill>
                ))}
              </div>
              <input
                type="range"
                min={CALENDAR_MIN_BAR_FONT_SIZE}
                max={CALENDAR_MAX_BAR_FONT_SIZE}
                step={1}
                value={prefs.barFontSize}
                onChange={(e) => onChange({ barFontSize: Number(e.target.value) })}
                aria-label="待办条字体大小"
                className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
              />
            </div>

            {/* Color by & Week start */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-ink">着色方式</span>
                <div className="grid grid-cols-2 gap-1">
                  {COLOR_BY_OPTIONS.map((opt) => (
                    <PresetPill
                      key={opt.value}
                      active={prefs.colorBy === opt.value}
                      onClick={() => onChange({ colorBy: opt.value })}
                    >
                      {opt.label === "按优先级" ? "优先级" : "分类"}
                    </PresetPill>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-ink">每周起始日</span>
                <div className="grid grid-cols-2 gap-1">
                  {WEEK_START_OPTIONS.map((opt) => (
                    <PresetPill
                      key={opt.value}
                      active={prefs.weekStart === opt.value}
                      onClick={() => onChange({ weekStart: opt.value })}
                    >
                      {opt.label}
                    </PresetPill>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end border-t border-line/70 pt-2.5">
            <Button type="button" size="sm" variant="ghost" onClick={onReset} className="h-7 text-xs">
              <RotateCcw className="size-3" />
              恢复默认
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function PresetPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-lg border px-2 py-1 text-center text-[11px] font-medium transition-colors",
        active
          ? "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent)]"
          : "border-line bg-surface-2/40 text-muted hover:border-line-strong hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
