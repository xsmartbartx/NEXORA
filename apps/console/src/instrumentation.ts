export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" || process.env.NEXT_RUNTIME === "edge") {
    const { initServerObservability } = await import("@nexora/observability");
    initServerObservability({ app: "console" });
  }
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") {
    const { startGrowthWorker } = await import("./lib/growth/worker");
    startGrowthWorker();
  }
}

export { captureRequestError as onRequestError } from "@nexora/observability";
