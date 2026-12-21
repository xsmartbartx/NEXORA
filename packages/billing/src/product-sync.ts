import { createHmac, timingSafeEqual } from "node:crypto";
import { logEvent } from "@nexora/telemetry";
import { listProductEntitlements, type ProductEntitlement } from "./entitlement";
import { PRODUCT_IDS, type ProductId } from "./plans";

/**
 * Core is the only place a plan is bought; each product's app is told the
 * result. Two directions, one shared secret per product:
 *
 * - Push: after Core records a change (Stripe webhook) and on a schedule
 *   (`reconcileProductPlans`), Core POSTs the organisation's entitlement to the
 *   app's `org-plan` endpoint.
 * - Pull: the app asks `GET /v1/internal/entitlements/:product[?org=…]` on its
 *   own schedule, so a missed push (the app was down) heals by itself.
 *
 * Both are signed `HMAC-SHA256(secret, "<unix-seconds>.<message>")`, hex, in
 * `X-Nexora-Timestamp` and `X-Nexora-Signature`. For a push the message is the
 * exact JSON body; for a pull it is `GET <path and query>`.
 *
 * A product is wired when its secret is set (`<PRODUCT>_SYNC_SECRET`); the push
 * also needs a URL (`<PRODUCT>_SYNC_URL`, or the default below). A self-hosted
 * product (NeuraWall, Prism) has no default URL: Core cannot reach a customer's
 * server, so it only pulls, with an API key linked to the organisation.
 */

/** How far a signed request's timestamp may be from now. */
export const SYNC_WINDOW_SECONDS = 300;

interface TargetDefaults {
  /** Env vars tried in order for the shared secret. */
  secretEnv: string[];
  /** Push URL when `<PRODUCT>_SYNC_URL` is not set; `null` means the product is pull-only by default. */
  defaultUrl: () => string | null;
}

const envBase = (name: string, fallback: string) =>
  (process.env[name] || fallback).replace(/\/$/, "");

const TARGETS: Record<ProductId, TargetDefaults> = {
  // Linegist is sold as Sentinel in the catalog (the same five tiers and quotas).
  sentinel: {
    secretEnv: ["SENTINEL_SYNC_SECRET", "LINEGIST_SYNC_SECRET"],
    defaultUrl: () =>
      `${envBase("LINEGIST_URL", "https://linegist.onenexora.com")}/api/internal/org-plan`,
  },
  cspm: { secretEnv: ["CSPM_SYNC_SECRET"], defaultUrl: () => null },
  gateway: { secretEnv: ["GATEWAY_SYNC_SECRET"], defaultUrl: () => null },
  // Vigilo was wired first, under the older names; both still work.
  vigilo: {
    secretEnv: ["VIGILO_SYNC_SECRET", "NEXORA_SYNC_SECRET"],
    defaultUrl: () =>
      `${envBase("VIGILO_API_URL", "https://vigilo-api.onenexora.com")}/v1/internal/org-plan`,
  },
  neurawall: { secretEnv: ["NEURAWALL_SYNC_SECRET"], defaultUrl: () => null },
  codereviewer: {
    secretEnv: ["CODEREVIEWER_SYNC_SECRET"],
    defaultUrl: () =>
      `${envBase("CODEREVIEWER_URL", "https://codereviewer.onenexora.com")}/api/internal/org-plan`,
  },
  omniflow: {
    secretEnv: ["OMNIFLOW_SYNC_SECRET"],
    defaultUrl: () =>
      `${envBase("OMNIFLOW_URL", "https://omniflow.onenexora.com")}/api/internal/org-plan`,
  },
  aurex: {
    secretEnv: ["AUREX_SYNC_SECRET"],
    defaultUrl: () =>
      `${envBase("AUREX_URL", "https://aurex.onenexora.com")}/api/internal/org-plan`,
  },
  prism: { secretEnv: ["PRISM_SYNC_SECRET"], defaultUrl: () => null },
};

export function productSyncSecret(product: ProductId): string | null {
  for (const name of TARGETS[product].secretEnv) {
    const value = process.env[name];
    if (value) return value;
  }
  return null;
}

/** The push URL, or null when this product is not pushed to (no secret, or pull-only). */
export function productSyncUrl(product: ProductId): string | null {
  if (!productSyncSecret(product)) return null;
  return process.env[`${product.toUpperCase()}_SYNC_URL`] || TARGETS[product].defaultUrl();
}

/**
 * Products whose app reads its own plan with an organisation's API key, so a
 * purchase reaches it with no shared secret. Prism joins NeuraWall here once a
 * Prism instance can read `/v1/entitlements/prism`.
 */
const PULLS_WITH_API_KEY: ProductId[] = ["neurawall"];

/**
 * Whether a plan bought in Core would reach the product's app. Console sells a
 * product only when this is true: Core would otherwise take the payment while
 * the app kept the customer on its free plan. A service that must not hold the
 * other products' secrets (Console) gets the wired products' names in
 * `PLAN_DELIVERY_PRODUCTS` instead, comma-separated.
 */
export function canDeliverPlan(product: ProductId): boolean {
  if (PULLS_WITH_API_KEY.includes(product) || productSyncSecret(product)) return true;
  return (process.env.PLAN_DELIVERY_PRODUCTS ?? "").split(",").includes(product);
}

export function signProductSync(secret: string, timestamp: number, message: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${message}`).digest("hex");
}

/** Checks a signed pull from a product's app. False for an unwired product, a stale timestamp or a wrong signature. */
export function verifyProductSyncRequest(
  product: ProductId,
  input: { timestamp: string | null; signature: string | null; message: string },
  now: number = Date.now(),
): boolean {
  const secret = productSyncSecret(product);
  if (!secret || !input.timestamp || !input.signature) return false;
  if (!/^\d{1,12}$/.test(input.timestamp)) return false;
  const timestamp = Number(input.timestamp);
  if (Math.abs(now / 1000 - timestamp) > SYNC_WINDOW_SECONDS) return false;
  const expected = Buffer.from(signProductSync(secret, timestamp, input.message), "hex");
  const given = Buffer.from(input.signature, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export type SyncResult = "synced" | "skipped";

/**
 * Pushes one organisation's entitlement to its product's app. `"skipped"` when
 * the product is not wired. Any other failure throws, so the Stripe webhook
 * answers non-2xx and Stripe redelivers; the push is idempotent and `as_of`
 * lets the app ignore an update older than one it already applied.
 */
export async function pushProductPlan(
  entitlement: ProductEntitlement,
  options: { asOf?: number; fetchImpl?: typeof fetch; now?: () => number } = {},
): Promise<SyncResult> {
  const secret = productSyncSecret(entitlement.product);
  const url = productSyncUrl(entitlement.product);
  if (!secret || !url) return "skipped";
  if (new URL(url).protocol !== "https:" && process.env.NODE_ENV === "production") {
    throw new Error(`${entitlement.product} plan sync URL must be https`);
  }
  const nowSeconds = Math.floor((options.now ?? Date.now)() / 1000);
  const body = JSON.stringify({
    clerk_org_id: entitlement.org_id,
    product: entitlement.product,
    plan_id: entitlement.plan_id,
    as_of: options.asOf ?? nowSeconds,
    current_period_end: entitlement.current_period_end,
    complimentary: entitlement.complimentary,
  });
  const response = await (options.fetchImpl ?? fetch)(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Nexora-Timestamp": String(nowSeconds),
      "X-Nexora-Signature": signProductSync(secret, nowSeconds, body),
    },
    body,
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`${entitlement.product} plan sync failed with HTTP ${response.status}`);
  }
  return "synced";
}

/**
 * Pushes and leaves an audit event either way (`billing.<product>_sync.completed`),
 * so the Control Center can show whether an app is receiving plans. A skipped
 * push is not an event. A failure is recorded and re-thrown.
 */
export async function pushProductPlanAndRecord(
  entitlement: ProductEntitlement,
  actorId: string,
  options: { asOf?: number; fetchImpl?: typeof fetch } = {},
): Promise<SyncResult> {
  const base = {
    orgId: entitlement.org_id,
    actorId,
    action: `billing.${entitlement.product}_sync.completed`,
    resourceType: `${entitlement.product}_plan`,
    resourceId: entitlement.org_id,
  };
  try {
    const result = await pushProductPlan(entitlement, options);
    if (result === "synced") {
      await logEvent({ ...base, outcome: "success", metadata: { planId: entitlement.plan_id } });
    }
    return result;
  } catch (error) {
    await logEvent({
      ...base,
      outcome: "failure",
      metadata: {
        planId: entitlement.plan_id,
        error: (error instanceof Error ? error.message : "unknown").slice(0, 120),
      },
    }).catch(() => {});
    throw error;
  }
}

export interface ReconcileSummary {
  product: ProductId;
  pushed: number;
  failed: number;
}

/**
 * Pushes every organisation Core knows a plan for, in every wired product, so
 * an app that missed a webhook-time push, or a complimentary organisation that
 * never had a payment, converges. Errors are counted, not thrown: one app being
 * down must not stop the others.
 */
export async function reconcileProductPlans(
  options: { products?: ProductId[]; fetchImpl?: typeof fetch } = {},
): Promise<ReconcileSummary[]> {
  const summaries: ReconcileSummary[] = [];
  for (const product of options.products ?? PRODUCT_IDS) {
    if (!productSyncUrl(product)) continue;
    const summary: ReconcileSummary = { product, pushed: 0, failed: 0 };
    for (const entitlement of await listProductEntitlements(product)) {
      try {
        // Not audited on success: this runs on a schedule and would repeat the same event every time.
        if ((await pushProductPlan(entitlement, options)) === "synced") summary.pushed += 1;
      } catch (error) {
        summary.failed += 1;
        await logEvent({
          orgId: entitlement.org_id,
          actorId: "plan-reconcile",
          action: `billing.${product}_sync.completed`,
          resourceType: `${product}_plan`,
          resourceId: entitlement.org_id,
          outcome: "failure",
          metadata: {
            planId: entitlement.plan_id,
            error: (error instanceof Error ? error.message : "unknown").slice(0, 120),
          },
        }).catch(() => {});
      }
    }
    summaries.push(summary);
  }
  return summaries;
}
