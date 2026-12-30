"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Check, Circle, Copy, Flame, Loader2, Pin, Plus, Repeat, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import type { TaskPriority } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { useContextMenu } from "@/components/ui/context-menu";
import { formatHabitFrequency, habitStreakUnit, type HabitItem } from "@/features/habits/types";
import { MemoComposer } from "@/features/memos/memo-composer";
import type { MemoAttachment, MemoItem } from "@/features/memos/types";
import { extractTagsFromContent, splitTextWithTags } from "@/lib/memo-tags";
import {
  formatTaskDateSpan,
  formatTimeRange,
  getTaskDateSpan,
  PRIORITY_META,
  type TaskItem,
} from "@/features/tasks/types";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { cn, formatRelative } from "@/lib/utils";

const PRIORITY_CYCLE: TaskPriority[] = ["p1", "p2", "p3", "p4"];

export function HomeTasksCard({
  initialTasks,
  initialOpenCount,
  todayYmd,
}: {
  initialTasks: TaskItem[];
  initialOpenCount: number;
  todayYmd: string;
}) {
  const router = useRouter();
  const { openContextMenu } = useContextMenu();
  const [tasks, setTasks] = useState<TaskItem[]>(initialTasks);
  const [openCount, setOpenCount] = useState(initialOpenCount);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickPriority, setQuickPriority] = useState<TaskPriority>("p2");
  const [creating, setCreating] = useState(false);
  const [completingIds, setCompletingIds] = useState<Record<string, boolean>>({});

  async function addQuickTask(event: React.FormEvent) {
    event.preventDefault();
    const title = quickTitle.trim();
    if (!title || creating) return;
    setCreating(true);
    try {
      const created = await apiFetch<TaskItem>("/api/tasks", {
        method: "POST",
        ...jsonBody({
          title,
          priority: quickPriority,
          startDate: todayYmd,
          dueDate: todayYmd,
          status: "todo",
          isAllDay: true,
        }),
      });
      setTasks((prev) => [created, ...prev].slice(0, 8));
      setOpenCount((c) => c + 1);
      setQuickTitle("");
      window.dispatchEvent(new CustomEvent("anon:workbench-counts", { detail: { openTasksDelta: 1 } }));
      toast.success("已添加到今日待办");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加待办失败");
    } finally {
      setCreating(false);
    }
  }

  async function completeTask(task: TaskItem) {
    if (completingIds[task.id]) return;
    setCompletingIds((prev) => ({ ...prev, [task.id]: true }));
    try {
      const data = await apiFetch<{ task: TaskItem; nextTask: TaskItem | null }>(
        `/api/tasks/${task.id}`,
        {
          method: "PATCH",
          ...jsonBody({ status: "done" }),
        },
      );
      setTasks((prev) => {
        const remaining = prev.filter((item) => item.id !== task.id);
        if (data.nextTask) {
          return [data.nextTask, ...remaining].slice(0, 8);
        }
        return remaining;
      });
      if (!data.nextTask) {
        setOpenCount((c) => Math.max(0, c - 1));
        window.dispatchEvent(new CustomEvent("anon:workbench-counts", { detail: { openTasksDelta: -1 } }));
      }
      toast.success(
        data.nextTask ? `已完成「${task.title}」，已自动生成下期任务` : `已完成「${task.title}」`,
      );
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新待办状态失败");
    } finally {
      setCompletingIds((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
    }
  }

  function cyclePriority() {
    const idx = PRIORITY_CYCLE.indexOf(quickPriority);
    setQuickPriority(PRIORITY_CYCLE[(idx + 1) % PRIORITY_CYCLE.length]!);
  }

  return (
    <section className="surface-card p-5">
      <div className="flex items-center justify-between border-b border-line pb-3">
        <div className="flex items-baseline gap-2">
          <h2 className="text-lg font-semibold tracking-tight">近期与今日待办</h2>
          <span className="font-mono text-xs text-muted">{openCount} 项</span>
        </div>
        <Link href="/tasks" className="text-xs font-medium text-[var(--accent)] hover:underline">
          进入规划视图 →
        </Link>
      </div>

      <form onSubmit={addQuickTask} className="mt-3.5 flex items-center gap-2">
        <button
          type="button"
          onClick={cyclePriority}
          title="切换优先级"
          className={cn(
            "shrink-0 rounded-lg border px-2 py-1.5 font-mono text-xs font-semibold transition-colors",
            PRIORITY_META[quickPriority].pillClass,
          )}
        >
          {PRIORITY_META[quickPriority].short}
        </button>
        <input
          type="text"
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.target.value)}
          placeholder="速记一条今日待办，按 Enter 保存…"
          className="h-9 min-w-0 flex-1 rounded-xl border border-line bg-surface-2/70 px-3 text-sm text-ink outline-none transition-colors placeholder:text-muted/70 focus:border-[var(--accent)] focus:bg-surface"
        />
        <Button type="submit" size="sm" variant="accent" disabled={!quickTitle.trim() || creating}>
          {creating ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
          添加
        </Button>
      </form>

      {tasks.length ? (
        <ul className="mt-3 divide-y divide-line">
          {tasks.map((task) => {
            const pMeta = PRIORITY_META[task.priority] ?? PRIORITY_META.p4;
            const timeRange = formatTimeRange(task);
            const span = getTaskDateSpan(task);
            const dateLabel = formatTaskDateSpan(task, true);
            const isOverdue = Boolean(span && span.end < todayYmd);
            const isActiveToday = Boolean(span && span.start <= todayYmd && span.end >= todayYmd);
            const busy = Boolean(completingIds[task.id]);

            return (
              <li
                key={task.id}
                onContextMenu={(e) => {
                  openContextMenu(e, {
                    title: task.title,
                    items: [
                      {
                        type: "item",
                        label: "标记已完成",
                        icon: <Check className="text-[var(--apple-green)]" />,
                        disabled: busy,
                        onSelect: () => void completeTask(task),
                      },
                      {
                        type: "item",
                        label: "进入待办规划",
                        icon: <ArrowUpRight />,
                        onSelect: () => router.push("/tasks"),
                      },
                      {
                        type: "item",
                        label: "复制标题",
                        icon: <Copy />,
                        onSelect: () => {
                          void navigator.clipboard.writeText(task.title);
                          toast.success("已复制待办标题");
                        },
                      },
                    ],
                  });
                }}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void completeTask(task)}
                    disabled={busy}
                    aria-label={`完成 ${task.title}`}
                    className="group grid size-6 shrink-0 place-items-center rounded-full text-muted transition-colors hover:text-[var(--primitive-success)]"
                  >
                    {busy ? (
                      <Loader2 className="size-4 animate-spin text-[var(--accent)]" />
                    ) : (
                      <>
                        <Circle className="size-4 group-hover:hidden" />
                        <Check className="hidden size-4 text-[var(--primitive-success)] group-hover:block" />
                      </>
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <Link
                      href="/tasks?view=list"
                      className="block truncate text-sm font-medium text-ink transition-colors hover:text-[var(--accent)]"
                    >
                      {task.title}
                    </Link>
                    {(dateLabel || timeRange || task.recurrenceRule) ? (
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-xs">
                        {span && dateLabel ? (
                          <span
                            className={cn(
                              isOverdue
                                ? "font-medium text-[var(--apple-red)]"
                                : isActiveToday
                                  ? "font-medium text-[var(--accent)]"
                                  : "text-muted",
                            )}
                          >
                            {isOverdue
                              ? `已逾期 · ${dateLabel}`
                              : span.start === todayYmd && span.end === todayYmd
                                ? "今天"
                                : isActiveToday
                                  ? `进行中 · ${dateLabel}`
                                  : dateLabel}
                          </span>
                        ) : null}
                        {timeRange ? <span className="text-muted">{timeRange}</span> : null}
                        {task.recurrenceRule ? (
                          <span className="inline-flex items-center gap-0.5 text-muted">
                            <Repeat className="size-3" />
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium uppercase",
                    pMeta.pillClass,
                  )}
                >
                  {pMeta.short}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-4 rounded-xl border border-dashed border-line px-4 py-8 text-center">
          <p className="text-sm text-muted">暂无未完成待办</p>
          <Link href="/tasks" className="mt-2 inline-block text-xs font-medium text-[var(--accent)]">
            前往日历待办规划 →
          </Link>
        </div>
      )}
    </section>
  );
}

export function HomeMemosCard({
  initialMemos,
  availableTags,
}: {
  initialMemos: MemoItem[];
  availableTags: string[];
}) {
  const router = useRouter();
  const { openContextMenu } = useContextMenu();
  const [memos, setMemos] = useState<MemoItem[]>(initialMemos);

  async function handlePublish(payload: {
    content: string;
    attachmentIds: string[];
    attachments: MemoAttachment[];
  }) {
    try {
      const created = await apiFetch<MemoItem>("/api/memos", {
        method: "POST",
        ...jsonBody({
          content: payload.content,
          attachmentIds: payload.attachmentIds,
          source: "web",
        }),
      });
      setMemos((prev) => [created, ...prev].slice(0, 4));
      window.dispatchEvent(new CustomEvent("anon:workbench-counts", { detail: { memosDelta: 1 } }));
      toast.success("已发送一条 Memo");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "发送 Memo 失败");
      throw error;
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-lg font-semibold tracking-tight">最近闪念</h2>
        <Link href="/memos" className="text-xs font-medium text-[var(--accent)] hover:underline">
          全部笔记 →
        </Link>
      </div>

      <MemoComposer
        availableTags={availableTags}
        placeholder="记一条闪念，支持 #标签 和粘贴图片（⌘/Ctrl+Enter 秒发）"
        submitLabel="发送"
        onSubmit={handlePublish}
      />

      {memos.length ? (
        <ul className="space-y-2.5">
          {memos.map((memo) => {
            const inlineTags = new Set(extractTagsFromContent(memo.content));
            const extraTags = memo.tags.filter((tag) => !inlineTags.has(tag));

            return (
              <li
                key={memo.id}
                onContextMenu={(e) => {
                  openContextMenu(e, {
                    title: "闪念笔记",
                    subtitle: memo.content.replace(/\s+/g, " ").trim().slice(0, 32),
                    items: [
                      {
                        type: "item",
                        label: "前往闪念流",
                        icon: <ArrowUpRight />,
                        onSelect: () => router.push("/memos"),
                      },
                      {
                        type: "item",
                        label: "复制全文",
                        icon: <Copy />,
                        onSelect: () => {
                          void navigator.clipboard.writeText(memo.content);
                          toast.success("已复制闪念内容");
                        },
                      },
                    ],
                  });
                }}
                className="surface-card p-3.5 transition-colors hover:border-line-strong"
              >
                <div className="flex items-start justify-between gap-2" data-section="memos">
                  <CompactMemoPreview
                    content={memo.content}
                    onTagClick={(tag) => router.push(`/memos?tag=${encodeURIComponent(tag)}`)}
                  />
                  {memo.pinned ? <Pin className="mt-0.5 size-3.5 shrink-0 text-[var(--accent)]" /> : null}
                </div>

                {memo.attachments.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {memo.attachments.slice(0, 4).map((att) => (
                      <a
                        key={att.id}
                        href={att.url}
                        target="_blank"
                        rel="noreferrer"
                        className="size-12 overflow-hidden rounded-lg border border-line bg-surface-2"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={att.url}
                          alt={att.filename}
                          width={48}
                          height={48}
                          loading="lazy"
                          decoding="async"
                          className="size-full object-cover"
                        />
                      </a>
                    ))}
                  </div>
                ) : null}

                <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-muted" data-section="memos">
                  <div className="flex min-w-0 flex-wrap items-center gap-1">
                    {extraTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => router.push(`/memos?tag=${encodeURIComponent(tag)}`)}
                        className="inline-flex items-center rounded-md border border-[color-mix(in_srgb,var(--section)_24%,transparent)] bg-[color-mix(in_srgb,var(--section)_10%,transparent)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--section)] hover:bg-[color-mix(in_srgb,var(--section)_18%,transparent)]"
                      >
                        <span className="mr-0.5 opacity-65">#</span>
                        {tag}
                      </button>
                    ))}
                  </div>
                  <span className="shrink-0 font-mono">{formatRelative(memo.createdAt)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="surface-card border-dashed px-4 py-8 text-center">
          <p className="text-sm text-muted">还没有记录任何闪念</p>
          <Link href="/memos" className="mt-2 inline-block text-xs font-medium text-[var(--accent)]">
            打开 Memos 时间流 →
          </Link>
        </div>
      )}
    </section>
  );
}

function CompactMemoPreview({
  content,
  onTagClick,
}: {
  content: string;
  onTagClick: (tag: string) => void;
}) {
  const cleaned = content
    .replace(/```[\s\S]*?```/g, "[代码块]")
    .replace(/^[#>\-*+\s]+(?=\S)/gm, (m) => (m.trim().startsWith("#") && !m.includes(" ") ? m : ""))
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .trim();
  const tokens = splitTextWithTags(cleaned);

  return (
    <p className="line-clamp-3 min-w-0 flex-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-soft">
      {tokens.map((token, idx) =>
        token.type === "tag" ? (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTagClick(token.value);
            }}
            className="mx-0.5 inline-flex items-baseline rounded-md border border-[color-mix(in_srgb,var(--section)_24%,transparent)] bg-[color-mix(in_srgb,var(--section)_11%,transparent)] px-1.5 py-[1px] align-baseline text-[0.87em] font-medium leading-[1.35] text-[var(--section)] hover:bg-[color-mix(in_srgb,var(--section)_18%,transparent)]"
          >
            <span className="mr-0.5 select-none opacity-65">#</span>
            {token.value}
          </button>
        ) : (
          <span key={idx}>{token.value}</span>
        ),
      )}
    </p>
  );
}

export function HomeHabitsCard({
  initialHabits,
  todayYmd,
}: {
  initialHabits: HabitItem[];
  todayYmd: string;
}) {
  const router = useRouter();
  const { openContextMenu } = useContextMenu();
  const [habits, setHabits] = useState<HabitItem[]>(initialHabits);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});

  const doneCount = habits.filter((h) => h.todayDone).length;

  async function toggleHabit(habit: HabitItem) {
    if (busyIds[habit.id]) return;
    setBusyIds((prev) => ({ ...prev, [habit.id]: true }));
    try {
      const isMulti = habit.frequencyType !== "daily" || habit.targetPerPeriod > 1;
      if (!isMulti && habit.todayDone) {
        const res = await apiFetch<{ habit: HabitItem }>(
          `/api/habits/${habit.id}/check-in?date=${encodeURIComponent(todayYmd)}`,
          { method: "DELETE" },
        );
        setHabits((prev) => prev.map((h) => (h.id === habit.id ? res.habit : h)));
        toast.success(`已取消「${habit.title}」今日打卡`);
      } else {
        const res = await apiFetch<{ habit: HabitItem }>(
          `/api/habits/${habit.id}/check-in`,
          {
            method: "POST",
            ...jsonBody({
              logDate: todayYmd,
              count: 1,
              mode: isMulti ? "increment" : "set",
            }),
          },
        );
        setHabits((prev) => prev.map((h) => (h.id === habit.id ? res.habit : h)));
        toast.success(`已完成「${habit.title}」打卡`);
      }
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "打卡失败");
    } finally {
      setBusyIds((prev) => {
        const next = { ...prev };
        delete next[habit.id];
        return next;
      });
    }
  }

  return (
    <section className="surface-card p-5">
      <div className="flex items-center justify-between border-b border-line pb-3">
        <div className="flex items-baseline gap-2">
          <h2 className="text-lg font-semibold tracking-tight">今日习惯打卡</h2>
          <span className="font-mono text-xs text-muted">
            {doneCount}/{habits.length}
          </span>
        </div>
        <Link href="/habits" className="text-xs font-medium text-[var(--accent)] hover:underline">
          全部习惯 →
        </Link>
      </div>

      {habits.length ? (
        <ul className="mt-3 divide-y divide-line">
          {habits.slice(0, 6).map((habit) => {
            const busy = Boolean(busyIds[habit.id]);
            const isMulti = habit.frequencyType !== "daily" || habit.targetPerPeriod > 1;
            const streakUnit = habitStreakUnit(habit.frequencyType);
            const periodCount =
              habit.frequencyType === "monthly"
                ? habit.monthCount
                : habit.frequencyType === "weekly"
                  ? habit.weekCount
                  : habit.todayCount;
            return (
              <li
                key={habit.id}
                onContextMenu={(e) => {
                  openContextMenu(e, {
                    title: habit.title,
                    items: [
                      {
                        type: "item",
                        label: isMulti
                          ? "今日打卡 +1"
                          : habit.todayDone
                            ? "撤销今日打卡"
                            : "今日打卡",
                        icon: habit.todayDone && !isMulti ? <RotateCcw /> : <Check />,
                        disabled: busy,
                        onSelect: () => void toggleHabit(habit),
                      },
                      {
                        type: "item",
                        label: "进入习惯页",
                        icon: <ArrowUpRight />,
                        onSelect: () => router.push("/habits"),
                      },
                    ],
                  });
                }}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: habit.color }}
                  />
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        "truncate text-sm font-medium",
                        habit.todayDone ? "text-muted line-through" : "text-ink",
                      )}
                    >
                      {habit.title}
                    </p>
                    <div className="mt-0.5 flex items-center gap-2 font-mono text-xs text-muted">
                      <span>{formatHabitFrequency(habit)}</span>
                      <span className="inline-flex items-center gap-0.5 text-[var(--apple-orange)]">
                        <Flame className="size-3" />
                        {habit.currentStreak}
                        {streakUnit}
                      </span>
                    </div>
                  </div>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant={habit.todayDone && !isMulti ? "outline" : "subtle"}
                  disabled={busy}
                  onClick={() => void toggleHabit(habit)}
                  className="h-7 shrink-0 px-2.5 text-xs"
                >
                  {busy ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : isMulti ? (
                    `+1 (${periodCount}/${habit.targetPerPeriod})`
                  ) : habit.todayDone ? (
                    <>
                      <Check className="size-3 text-[var(--primitive-success)]" />
                      已完成
                    </>
                  ) : (
                    "打卡"
                  )}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-4 rounded-xl border border-dashed border-line px-4 py-7 text-center">
          <p className="text-sm text-muted">暂无习惯记录</p>
          <Link href="/habits" className="mt-2 inline-block text-xs font-medium text-[var(--accent)]">
            前往创建每日习惯 →
          </Link>
        </div>
      )}
    </section>
  );
}
