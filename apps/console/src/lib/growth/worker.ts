/**
 * Growth's background work: scheduled reports, their emails, events for the
 * automation webhook, and report retention. Runs in Console's Node process,
 * first a minute after start, then every `GROWTH_WORKER_INTERVAL_MINUTES`
 * (default 5; 0 switches it off). Each step claims its rows in the database, so
 * a second Console process would share the work, not repeat it.
 */
const DEFAULT_INTERVAL_MINUTES = 5;
const FIRST_RUN_DELAY_MS = 60_000;

export interface RunSummary {
  done: number;
  failed: number;
}

export function workerIntervalMs(raw: string | undefined): number | null {
  const minutes = raw === undefined || raw === "" ? DEFAULT_INTERVAL_MINUTES : Number(raw);
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  return Math.max(minutes, 1) * 60_000;
}

type Step = readonly [name: string, run: () => Promise<RunSummary | number>];

/** Runs every step; one that fails is logged and does not stop the others. */
export async function runSteps(steps: readonly Step[]): Promise<void> {
  for (const [name, run] of steps) {
    try {
      const result = await run();
      const { done, failed } = typeof result === "number" ? { done: result, failed: 0 } : result;
      if (failed > 0) console.warn(`[growth] ${name}: ${done} done, ${failed} failed`);
      else if (done > 0) console.info(`[growth] ${name}: ${done} done`);
    } catch (error) {
      console.error(`[growth] ${name} failed`, error instanceof Error ? error.message : error);
    }
  }
}

let started = false;

export function startGrowthWorker(): void {
  const interval = workerIntervalMs(process.env.GROWTH_WORKER_INTERVAL_MINUTES);
  if (started || interval === null) return;
  started = true;

  let running = false;
  const run = async () => {
    if (running) return; // A slow provider must not stack runs.
    running = true;
    try {
      const [schedule, deliveries, events] = await Promise.all([
        import("./schedule"),
        import("./deliveries"),
        import("./events"),
      ]);
      await runSteps([
        ["scheduled reports", () => schedule.runDueSchedules()],
        ["report emails", () => deliveries.sendDueDeliveries()],
        ["automation events", () => events.sendDueEvents()],
        ["campaign and approval outbox", () => events.sendDueGrowthAutomationEvents()],
        ["report retention", () => schedule.applyReportRetention()],
      ]);
    } finally {
      running = false;
    }
  };

  setTimeout(() => {
    void run();
    setInterval(() => void run(), interval).unref();
  }, FIRST_RUN_DELAY_MS).unref();
}
