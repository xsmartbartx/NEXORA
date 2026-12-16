/**
 * Pushes every product's plans to its app on a schedule (`reconcileProductPlans`),
 * so an app that missed a webhook-time push, or a complimentary organisation
 * that never paid, converges without anyone running anything. Runs in the API's
 * one Node process: first a minute after start (so a deploy applies a changed
 * `NEXORA_COMPLIMENTARY_ORG_IDS` right away), then every
 * `PLAN_RECONCILE_INTERVAL_MINUTES` (default 360; 0 switches it off).
 */
const DEFAULT_INTERVAL_MINUTES = 360;
const FIRST_RUN_DELAY_MS = 60_000;

export function reconcileIntervalMs(raw: string | undefined): number | null {
  const minutes = raw === undefined || raw === "" ? DEFAULT_INTERVAL_MINUTES : Number(raw);
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  return Math.max(minutes, 5) * 60_000;
}

let started = false;

export function startPlanReconciler(): void {
  const interval = reconcileIntervalMs(process.env.PLAN_RECONCILE_INTERVAL_MINUTES);
  if (started || interval === null) return;
  started = true;

  let running = false;
  const run = async () => {
    if (running) return; // A slow app must not stack runs.
    running = true;
    try {
      const { reconcileProductPlans } = await import("@nexora/billing");
      const summaries = await reconcileProductPlans();
      for (const { product, pushed, failed } of summaries) {
        const line = `[plan-reconcile] ${product}: ${pushed} pushed, ${failed} failed`;
        if (failed > 0) console.warn(line);
        else console.info(line);
      }
    } catch (error) {
      console.error("[plan-reconcile] run failed", error instanceof Error ? error.message : error);
    } finally {
      running = false;
    }
  };

  setTimeout(() => {
    void run();
    setInterval(() => void run(), interval).unref();
  }, FIRST_RUN_DELAY_MS).unref();
}
