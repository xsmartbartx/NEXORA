import Stripe from "stripe";
import { and, eq } from "drizzle-orm";
import {
  db,
  growthRevenueAdjustments,
  growthRevenueEvents,
  growthRevenueRefundStatusEvents,
  subscriptions,
} from "@nexora/database";
import { logEvent } from "@nexora/telemetry";
import {
  recordRevenueIngestionFailure,
  recordRevenueIngestionSuccess,
  recordRevenueIntegrityException,
} from "./revenue-ingestion-integrity";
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
  const currency = typeof invoice.currency === "string" ? invoice.currency.toLowerCase() : "";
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
  const billingReason = typeof invoice.billing_reason === "string" ? invoice.billing_reason : null;

  let recorded: { id: string } | undefined;
  try {
    [recorded] = await db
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
  } catch (error) {
    await recordRevenueIngestionFailure(orgId, "invoice_paid", "invoice_write_failed");
    throw error;
  }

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
  } else {
    const [existingByInvoice] = await db
      .select({
        stripeEventId: growthRevenueEvents.stripeEventId,
        stripeSubscriptionId: growthRevenueEvents.stripeSubscriptionId,
        stripeCustomerId: growthRevenueEvents.stripeCustomerId,
        amountPaidMinor: growthRevenueEvents.amountPaidMinor,
        currency: growthRevenueEvents.currency,
      })
      .from(growthRevenueEvents)
      .where(eq(growthRevenueEvents.stripeInvoiceId, invoiceId))
      .limit(1);
    const [existingByEvent] = await db
      .select({ stripeInvoiceId: growthRevenueEvents.stripeInvoiceId })
      .from(growthRevenueEvents)
      .where(eq(growthRevenueEvents.stripeEventId, event.id))
      .limit(1);
    const exactDuplicate = Boolean(
      existingByInvoice &&
        existingByInvoice.stripeEventId === event.id &&
        existingByInvoice.stripeSubscriptionId === subscriptionId &&
        existingByInvoice.stripeCustomerId === customerId &&
        existingByInvoice.amountPaidMinor === amountPaid &&
        existingByInvoice.currency === currency &&
        existingByEvent?.stripeInvoiceId === invoiceId,
    );
    if (!exactDuplicate) {
      await recordRevenueIntegrityException({
        orgId,
        exceptionType: "duplicate_event",
        severity: "critical",
        identity: `${event.id}:${invoiceId}`,
        referenceId: invoiceId,
        detailCode: "invoice_identity_conflict",
      });
      await recordRevenueIngestionFailure(orgId, "invoice_paid", "duplicate_invoice_conflict");
      return;
    }
  }

  await recordRevenueIngestionSuccess(orgId, "invoice_paid");
}

/**
 * Append refund/credit-note facts only after resolving their invoice to an
 * already verified NEXORA paid-invoice row. Credit notes are informational
 * adjustments and are never added to cash refunds; the dashboard must keep
 * these categories separate to avoid double subtraction.
 */
async function recordRevenueAdjustment(input: {
  event: StripeEvent;
  objectId: string;
  invoiceId: string;
  type: "refund" | "credit_note";
  amount: unknown;
  currency: unknown;
  status: "succeeded" | "pending" | "issued" | "void";
  occurredAt: unknown;
}): Promise<void> {
  const { event, objectId, invoiceId, type, status } = input;
  const amount = input.amount;
  const currency = typeof input.currency === "string" ? input.currency.toLowerCase() : "";
  const occurredAt =
    typeof input.occurredAt === "number" && Number.isSafeInteger(input.occurredAt)
      ? input.occurredAt
      : event.created;
  if (!invoiceId || !objectId || typeof event.id !== "string") return;
  if (type === "refund" && status !== "pending" && status !== "succeeded") return;

  const [invoice] = await db
    .select({
      orgId: growthRevenueEvents.orgId,
      currency: growthRevenueEvents.currency,
    })
    .from(growthRevenueEvents)
    .where(eq(growthRevenueEvents.stripeInvoiceId, invoiceId))
    .limit(1);
  // Tenant ownership is established only by the verified invoice ledger.
  // An unmatched invoice has no safe tenant to attach an exception to.
  if (!invoice) return;

  if (!Number.isSafeInteger(amount) || (amount as number) < 0) {
    await recordRevenueIntegrityException({
      orgId: invoice.orgId,
      exceptionType: "invalid_amount",
      severity: "critical",
      identity: `${event.id}:${objectId}`,
      referenceId: objectId,
      detailCode: "invalid_adjustment_amount",
    });
    await recordRevenueIngestionFailure(invoice.orgId, "revenue_adjustment", "invalid_adjustment_amount");
    return;
  }
  if (!/^[a-z]{3}$/.test(currency)) {
    await recordRevenueIntegrityException({
      orgId: invoice.orgId,
      exceptionType: "invalid_amount",
      severity: "critical",
      identity: `${event.id}:${objectId}`,
      referenceId: objectId,
      detailCode: "invalid_adjustment_currency",
    });
    await recordRevenueIngestionFailure(invoice.orgId, "revenue_adjustment", "invalid_adjustment_currency");
    return;
  }
  if (invoice.currency !== currency) {
    await recordRevenueIntegrityException({
      orgId: invoice.orgId,
      exceptionType: "currency_mismatch",
      severity: "warning",
      identity: `${event.id}:${objectId}`,
      referenceId: objectId,
      detailCode: "invoice_adjustment_currency_mismatch",
    });
    await recordRevenueIngestionFailure(invoice.orgId, "revenue_adjustment", "currency_mismatch");
    return;
  }

  let refundStatusObservationAccepted = false;
  if (type === "refund") {
    const statusEventId = `${event.id}:${objectId}`;
    const [statusEvent] = await db
      .insert(growthRevenueRefundStatusEvents)
      .values({
        orgId: invoice.orgId,
        stripeEventId: statusEventId,
        stripeObjectId: objectId,
        stripeInvoiceId: invoiceId,
        status,
        amountMinor: amount as number,
        currency,
        occurredAt: new Date(event.created * 1000),
      })
      .onConflictDoNothing()
      .returning({ id: growthRevenueRefundStatusEvents.id });

    if (statusEvent) {
      refundStatusObservationAccepted = true;
    } else {
      const [existingStatusEvent] = await db
        .select({
          stripeObjectId: growthRevenueRefundStatusEvents.stripeObjectId,
          stripeInvoiceId: growthRevenueRefundStatusEvents.stripeInvoiceId,
          status: growthRevenueRefundStatusEvents.status,
          amountMinor: growthRevenueRefundStatusEvents.amountMinor,
          currency: growthRevenueRefundStatusEvents.currency,
          occurredAt: growthRevenueRefundStatusEvents.occurredAt,
        })
        .from(growthRevenueRefundStatusEvents)
        .where(
          and(
            eq(growthRevenueRefundStatusEvents.orgId, invoice.orgId),
            eq(growthRevenueRefundStatusEvents.stripeEventId, statusEventId),
          ),
        )
        .limit(1);
      refundStatusObservationAccepted = Boolean(
        existingStatusEvent &&
          existingStatusEvent.stripeObjectId === objectId &&
          existingStatusEvent.stripeInvoiceId === invoiceId &&
          existingStatusEvent.status === status &&
          existingStatusEvent.amountMinor === amount &&
          existingStatusEvent.currency === currency &&
          existingStatusEvent.occurredAt.getTime() === event.created * 1000,
      );
      if (!refundStatusObservationAccepted) {
        await recordRevenueIntegrityException({
          orgId: invoice.orgId,
          exceptionType: "duplicate_event",
          severity: "critical",
          identity: statusEventId,
          referenceId: objectId,
          detailCode: "refund_status_event_conflict",
        });
        await recordRevenueIngestionFailure(
          invoice.orgId,
          "revenue_adjustment",
          "refund_status_event_conflict",
        );
        return;
      }
    }
  }

  let recorded: { id: string } | undefined;
  try {
    [recorded] = await db
      .insert(growthRevenueAdjustments)
      .values({
        orgId: invoice.orgId,
        stripeEventId: `${event.id}:${objectId}`,
        stripeObjectId: objectId,
        stripeInvoiceId: invoiceId,
        adjustmentType: type,
        status,
        amountMinor: amount as number,
        currency,
        occurredAt: new Date(occurredAt * 1000),
      })
      .onConflictDoNothing()
      .returning({ id: growthRevenueAdjustments.id });
  } catch (error) {
    await recordRevenueIngestionFailure(invoice.orgId, "revenue_adjustment", "adjustment_write_failed");
    throw error;
  }

  if (recorded) {
    await logEvent({
      orgId: invoice.orgId,
      actorId: "stripe-webhook",
      action: `billing.${type === "refund" ? "refund" : "credit_note"}.recorded`,
      resourceType: "growth_revenue_adjustment",
      resourceId: recorded.id,
      metadata: { amountMinor: amount, currency, status },
    }).catch(() => {});
  } else {
    const [existingByEvent] = await db
      .select({
        stripeObjectId: growthRevenueAdjustments.stripeObjectId,
        stripeInvoiceId: growthRevenueAdjustments.stripeInvoiceId,
        adjustmentType: growthRevenueAdjustments.adjustmentType,
        status: growthRevenueAdjustments.status,
        amountMinor: growthRevenueAdjustments.amountMinor,
        currency: growthRevenueAdjustments.currency,
      })
      .from(growthRevenueAdjustments)
      .where(eq(growthRevenueAdjustments.stripeEventId, `${event.id}:${objectId}`))
      .limit(1);
    const [existingRefund] =
      type === "refund"
        ? await db
            .select({
              stripeInvoiceId: growthRevenueAdjustments.stripeInvoiceId,
              status: growthRevenueAdjustments.status,
              amountMinor: growthRevenueAdjustments.amountMinor,
              currency: growthRevenueAdjustments.currency,
            })
            .from(growthRevenueAdjustments)
            .where(
              and(
                eq(growthRevenueAdjustments.stripeObjectId, objectId),
                eq(growthRevenueAdjustments.adjustmentType, "refund"),
              ),
            )
            .limit(1)
        : [undefined];
    const exactDuplicate = Boolean(
      (existingByEvent &&
        existingByEvent.stripeObjectId === objectId &&
        existingByEvent.stripeInvoiceId === invoiceId &&
        existingByEvent.adjustmentType === type &&
        existingByEvent.status === status &&
        existingByEvent.amountMinor === amount &&
        existingByEvent.currency === currency) ||
        (existingRefund &&
          existingRefund.stripeInvoiceId === invoiceId &&
          existingRefund.status === status &&
          existingRefund.amountMinor === amount &&
          existingRefund.currency === currency),
    );
    const compatibleRefundLifecycleObservation = Boolean(
      type === "refund" &&
        refundStatusObservationAccepted &&
        existingRefund &&
        existingRefund.stripeInvoiceId === invoiceId &&
        existingRefund.amountMinor === amount &&
        existingRefund.currency === currency,
    );
    if (!exactDuplicate && !compatibleRefundLifecycleObservation) {
      const pendingRefundTransition =
        type === "refund" && existingRefund?.status === "pending" && status === "succeeded";
      await recordRevenueIntegrityException({
        orgId: invoice.orgId,
        exceptionType: "duplicate_event",
        severity: pendingRefundTransition ? "warning" : "critical",
        identity: `${event.id}:${objectId}`,
        referenceId: objectId,
        detailCode: pendingRefundTransition
          ? "refund_status_transition_unapplied"
          : "adjustment_identity_conflict",
      });
      await recordRevenueIngestionFailure(
        invoice.orgId,
        "revenue_adjustment",
        pendingRefundTransition ? "refund_status_transition_unapplied" : "adjustment_identity_conflict",
      );
      return;
    }
  }

  await recordRevenueIngestionSuccess(invoice.orgId, "revenue_adjustment");
}

async function recordRefundedCharge(event: StripeEvent): Promise<void> {
  const charge = asRecord(event.data.object);
  const invoiceId = stripeObjectId(charge?.invoice);
  const refunds = asRecord(charge?.refunds);
  const data = Array.isArray(refunds?.data) ? refunds.data : [];
  for (const rawRefund of data) {
    const refund = asRecord(rawRefund);
    if (!refund || (refund.status !== "succeeded" && refund.status !== "pending")) continue;
    const refundId = typeof refund.id === "string" ? refund.id : null;
    if (!refundId) continue;
    await recordRevenueAdjustment({
      event,
      objectId: refundId,
      invoiceId: invoiceId ?? "",
      type: "refund",
      amount: refund.amount,
      currency: refund.currency ?? charge?.currency,
      status: refund.status,
      occurredAt: refund.created,
    });
  }
}

async function recordCreditNote(event: StripeEvent): Promise<void> {
  const creditNote = asRecord(event.data.object);
  const invoiceId = stripeObjectId(creditNote?.invoice);
  const creditNoteId = typeof creditNote?.id === "string" ? creditNote.id : null;
  if (!creditNoteId) return;
  await recordRevenueAdjustment({
    event,
    objectId: creditNoteId,
    invoiceId: invoiceId ?? "",
    type: "credit_note",
    amount: creditNote?.total,
    currency: creditNote?.currency,
    status: creditNote?.status === "void" ? "void" : "issued",
    occurredAt: creditNote?.created,
  });
}

export async function applySubscriptionEvent(event: StripeEvent): Promise<void> {
  if (event.type === "charge.refunded") {
    await recordRefundedCharge(event);
    return;
  }
  if (event.type === "credit_note.created" || event.type === "credit_note.voided") {
    await recordCreditNote(event);
    return;
  }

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
