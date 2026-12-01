import Stripe from "stripe";
import { and, eq } from "drizzle-orm";
import { db, growthRevenueEvents, subscriptions } from "@nexora/database";
import { logEvent } from "@nexora/telemetry";
import { PLANS, type ProductId } from "./plans";
import {
  codereviewerPlanFor,
  syncCodeReviewerPlan,
  type CodeReviewerPlanId,
} from "./codereviewer-sync";
import { syncVigiloPlan, vigiloPlanFor, type VigiloPlanId } from "./vigilo-sync";

/** Re-exported so consumers (the webhook route in apps/api) don't need their own `stripe` dependency just for this type. */
export type StripeEvent = Stripe.Event;

export interface SignatureVerifyResult {
  ok: boolean;
  reason?: string;
  event?: StripeEvent;
}

/**
 * `Stripe.webhooks` is a static method — it needs only the webhook signing
 * secret, never a full API client, so the webhook route (apps/api) doesn't
 * need `STRIPE_SECRET_KEY` at all. Uses Stripe's own verification rather
 * than a hand-rolled HMAC: it handles the documented `t=...,v1=...` header
 * format, replay-tolerance window and timing-safe comparison itself.
 */
export function verifyStripeSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
): SignatureVerifyResult {
  if (!signatureHeader) return { ok: false, reason: "missing_signature_header" };

  try {
    const event = Stripe.webhooks.constructEvent(rawBody, signatureHeader, secret);
    return { ok: true, event };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "signature_verification_failed";
    return { ok: false, reason };
  }
}

/**
 * Which product+tier a Stripe price id belongs to — the plan catalog itself
 * is the source of truth, not anything Stripe tells us about the price.
 * `undefined` for a price this account doesn't recognise (e.g. a leftover
 * archived price, or one from Vigilo's shared use of the same account).
 */
function planForStripePrice(stripePriceId: string | undefined): (typeof PLANS)[number] | undefined {
  if (!stripePriceId) return undefined;
  return PLANS.find((plan) => Object.values(plan.stripePriceIds).includes(stripePriceId));
}

/**
 * Billing webhook ingestion. Subscription events feed `subscriptions` (§4.1: Billing feeds Entitlements, it
 * doesn't decide access itself — this function is where that feed lands).
 * One row per (organisation, product): a resubscribe after cancellation
 * updates the same row rather than creating a second one, keyed by
 * `(orgId, product)` — not by Stripe's subscription id, which changes
 * across a cancel/resubscribe.
 *
 * A single Stripe Subscription can hold more than one item — a bundle
 * checkout (checkout.ts's `createBundleCheckoutSession`) puts every
 * product's price on one subscription so they bill and discount together —
 * so this writes one row per item, not one per event. Each item's product
 * is resolved by matching its price id against the plan catalog rather than
 * trusting subscription-level metadata, which couldn't disambiguate more
 * than one product on the same subscription anyway.
 *
 * `orgId` still travels via the subscription's own `metadata` (set at
 * Checkout Session creation, see checkout.ts) — Stripe has no concept of it
 * on its own.
 */
type StripeRecord = Record<string, unknown>;

function asRecord(value: unknown): StripeRecord | null {
  return typeof value === "object" && value !== null ? (value as StripeRecord) : null;
}

function stripeObjectId(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0) return value;
  const object = asRecord(value);
  return typeof object?.id === "string" && object.id.length > 0 ? object.id : null;
}

function validOrgId(value: unknown): value is string {
  return typeof value === "string" && /^org_[A-Za-z0-9]{1,120}$/.test(value);
}

/**
 * Store only verified invoice-paid facts. The signed Stripe event is the
 * source of truth; org ownership is resolved from the known subscription
 * row or its signed subscription-details metadata when webhook delivery
 * arrives before the subscription.created event.
 */
async function recordPaidInvoice(event: StripeEvent): Promise<void> {
  const invoice = asRecord(event.data.object);
  if (!invoice) return;

  const invoiceId = typeof invoice.id === "string" ? invoice.id : null;
  const customerId = stripeObjectId(invoice.customer);
  const parent = asRecord(invoice.parent);
  const subscriptionDetails = asRecord(parent?.subscription_details);
  const subscriptionId =
    stripeObjectId(invoice.subscription) ?? stripeObjectId(subscriptionDetails?.subscription);
  const amountPaid = invoice.amount_paid;
  const currency =
    typeof invoice.currency === "string" ? invoice.currency.toLowerCase() : "";
  const invoiceCreated = invoice.created;
  const statusTransitions = asRecord(invoice.status_transitions);
  const paidAt = statusTransitions?.paid_at;
  const metadata = asRecord(subscriptionDetails?.metadata);
  const metadataOrgId = metadata?.orgId;

  if (
    !invoiceId ||
    !customerId ||
    !subscriptionId ||
    !Number.isSafeInteger(amountPaid) ||
    (amountPaid as number) < 0 ||
    !/^[a-z]{3}$/.test(currency) ||
    !Number.isSafeInteger(invoiceCreated) ||
    typeof event.id !== "string"
  ) {
    return;
  }

  const [subscription] = await db
    .select({
      orgId: subscriptions.orgId,
      stripeCustomerId: subscriptions.stripeCustomerId,
    })
    .from(subscriptions)
    .where(eq(subscriptions.stripeSubscriptionId, subscriptionId))
    .limit(1);

  if (!subscription) {
    // Stripe does not guarantee event ordering. Retry an invoice carrying our
    // signed org marker until the subscription webhook establishes ownership.
    // Do not write from metadata alone: a purged organisation must not be revived.
    if (validOrgId(metadataOrgId)) {
      throw new Error("Stripe subscription mapping is not available yet");
    }
    return;
  }
  if (subscription.stripeCustomerId !== customerId) return;
  if (validOrgId(metadataOrgId) && metadataOrgId !== subscription.orgId) return;
  const orgId = subscription.orgId;

  const paidAtSeconds =
    typeof paidAt === "number" && Number.isSafeInteger(paidAt) && paidAt > 0
      ? paidAt
      : event.created;
  const billingReason =
    typeof invoice.billing_reason === "string" ? invoice.billing_reason : null;

  const [recorded] = await db
    .insert(growthRevenueEvents)
    .values({
      orgId,
      stripeEventId: event.id,
      stripeInvoiceId: invoiceId,
      stripeSubscriptionId: subscriptionId,
      stripeCustomerId: customerId,
      amountPaidMinor: amountPaid as number,
      currency,
      billingReason,
      invoiceCreatedAt: new Date((invoiceCreated as number) * 1000),
      paidAt: new Date(paidAtSeconds * 1000),
    })
    .onConflictDoNothing()
    .returning({ id: growthRevenueEvents.id });

  if (recorded) {
    await logEvent({
      orgId,
      actorId: "stripe-webhook",
      action: "billing.invoice_paid.recorded",
      resourceType: "growth_revenue_event",
      resourceId: recorded.id,
      metadata: {
        amountPaidMinor: amountPaid,
        currency,
        billingReason,
      },
    }).catch(() => {});
  }
}

export async function applySubscriptionEvent(event: StripeEvent): Promise<void> {
  if (event.type === "invoice.paid") {
    await recordPaidInvoice(event);
    return;
  }
  if (!event.type.startsWith("customer.subscription.")) return;

  const subscription = event.data.object as Stripe.Subscription;
  // The Stripe account is shared with Vigilo, whose subscriptions carry
  // `vigilo_account_email` instead of `orgId` — not ours to apply. Ignore
  // rather than error: a non-2xx makes Stripe retry for days and then
  // disable this endpoint for every product.
  const orgId = subscription.metadata?.orgId;
  if (!orgId) return;

  const customerId =
    typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;

  for (const item of subscription.items.data) {
    const plan = planForStripePrice(item.price.id);
    if (!plan) continue; // Not one of our products' prices — nothing to record.
    const product: ProductId = plan.product;

    const values = {
      orgId,
      product,
      planId: plan.id,
      status: subscription.status,
      stripeSubscriptionId: subscription.id,
      stripeCustomerId: customerId,
      currentPeriodEnd: new Date(item.current_period_end * 1000),
      updatedAt: new Date(),
    };

    const [existing] = await db
      .select({ id: subscriptions.id })
      .from(subscriptions)
      .where(and(eq(subscriptions.orgId, orgId), eq(subscriptions.product, product)))
      .limit(1);

    if (existing) {
      await db
        .update(subscriptions)
        .set(values)
        .where(and(eq(subscriptions.orgId, orgId), eq(subscriptions.product, product)));
    } else if (event.type !== "customer.subscription.deleted") {
      // A deletion for an org+product with no row means the org itself was
      // deleted (purgeOrganizationData cancels the subscription, then Stripe
      // notifies us) — re-inserting it would resurrect the purged org's
      // billing state.
      await db.insert(subscriptions).values(values);
    }

    // Vigilo enforces its own access, so it is told the resulting plan. This
    // runs after the write above (the source of truth is already saved) and
    // throws on failure, so Stripe redelivers an event that is safe to replay.
    if (product === "vigilo") {
      await syncVigiloAndRecord(
        orgId,
        event.type === "customer.subscription.deleted"
          ? "free"
          : vigiloPlanFor(subscription.status),
      );
    }
    // CodeReviewer likewise; the event time lets it ignore an update that
    // arrives after a newer one.
    if (product === "codereviewer") {
      await syncCodeReviewerAndRecord(
        orgId,
        event.type === "customer.subscription.deleted"
          ? "free"
          : codereviewerPlanFor(plan.id, subscription.status),
        event.created,
      );
    }
  }
}

/**
 * Runs the plan sync and leaves an audit event either way, so the Control
 * Center can show whether Vigilo is receiving plan changes. A skipped sync
 * (no secret configured) is not an event. A failure is recorded and then
 * re-thrown, so the webhook still answers non-2xx and Stripe redelivers.
 */
async function syncVigiloAndRecord(orgId: string, planId: VigiloPlanId): Promise<void> {
  const base = { orgId, actorId: "stripe-webhook", resourceType: "vigilo_plan", resourceId: orgId };
  try {
    if ((await syncVigiloPlan({ orgId, planId })) === "synced") {
      await logEvent({
        ...base,
        action: "billing.vigilo_sync.completed",
        outcome: "success",
        metadata: { planId },
      });
    }
  } catch (error) {
    await logEvent({
      ...base,
      action: "billing.vigilo_sync.completed",
      outcome: "failure",
      metadata: {
        planId,
        error: (error instanceof Error ? error.message : "unknown").slice(0, 120),
      },
    }).catch(() => {});
    throw error;
  }
}

/** As `syncVigiloAndRecord`, for CodeReviewer (ADR-0015). */
async function syncCodeReviewerAndRecord(
  orgId: string,
  planId: CodeReviewerPlanId,
  asOf: number,
): Promise<void> {
  const base = {
    orgId,
    actorId: "stripe-webhook",
    resourceType: "codereviewer_plan",
    resourceId: orgId,
  };
  try {
    if ((await syncCodeReviewerPlan({ orgId, planId, asOf })) === "synced") {
      await logEvent({
        ...base,
        action: "billing.codereviewer_sync.completed",
        outcome: "success",
        metadata: { planId },
      });
    }
  } catch (error) {
    await logEvent({
      ...base,
      action: "billing.codereviewer_sync.completed",
      outcome: "failure",
      metadata: {
        planId,
        error: (error instanceof Error ? error.message : "unknown").slice(0, 120),
      },
    }).catch(() => {});
    throw error;
  }
}
