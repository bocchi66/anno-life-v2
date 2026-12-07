/**
 * Lazily starts the in-process cron loop from a server component.
 * (A Next.js `instrumentation.ts` would be bundled for the edge runtime too,
 * which drags Node-only database drivers into that bundle.)
 */
let started = false;

export async function ensureSchedulerStarted(): Promise<void> {
  if (started || process.env.ANON_DISABLE_SCHEDULER === "1") return;
  started = true;
  try {
    const { startScheduler } = await import("./scheduler");
    startScheduler();
  } catch (error) {
    console.error("[anon-life] scheduler failed to start", error);
  }
}
