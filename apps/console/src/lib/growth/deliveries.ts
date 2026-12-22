import { and, asc, eq, lte, sql } from "drizzle-orm";
import { clerkClient } from "@nexora/auth/server";
import {
  db,
  growthReportDeliveries,
  growthReportSnapshots,
  growthReportSubscribers,
} from "@nexora/database";
import { EmailError, isEmailConfigured, sendEmail } from "./mailer";
import { composeReportEmail } from "./report-email";
import type { RunSummary } from "./worker";

/** Retries wait 10 minutes, then twice as long each time: the sixth and last comes after about five hours. */
const MAX_ATTEMPTS = 6;
const BATCH = 100;

/**
 * The verified primary address of a user who is a member of the organisation
 * right now, or null. A Clerk failure throws: without an answer nothing is sent.
 */
export async function memberEmail(orgId: string, userId: string): Promise<string | null> {
  const client = await clerkClient();
  const memberships = await client.organizations.getOrganizationMembershipList({
    organizationId: orgId,
    userId: [userId],
    limit: 1,
  });
  if (memberships.data[0]?.publicUserData?.userId !== userId) return null;
  const { primaryEmailAddress } = await client.users.getUser(userId);
  return primaryEmailAddress?.verification?.status === "verified"
    ? primaryEmailAddress.emailAddress
    : null;
}

export interface DeliveryDeps {
  lookUpEmail: typeof memberEmail;
  send: typeof sendEmail;
}

/**
 * Sends the queued report emails. An attempt is recorded, and the next one put
 * off, before sending: a crash in between delays the email instead of looping on it.
 */
export async function sendDueDeliveries(
  now: Date = new Date(),
  { lookUpEmail, send }: DeliveryDeps = { lookUpEmail: memberEmail, send: sendEmail },
): Promise<RunSummary> {
  const summary: RunSummary = { done: 0, failed: 0 };
  if (!isEmailConfigured()) return summary;
  const consoleUrl = process.env.NEXT_PUBLIC_CONSOLE_URL ?? "http://localhost:3002";

  const due = and(
    eq(growthReportDeliveries.status, "pending"),
    lte(growthReportDeliveries.availableAt, now),
  );
  const queued = await db
    .select({ id: growthReportDeliveries.id })
    .from(growthReportDeliveries)
    .where(due)
    .orderBy(asc(growthReportDeliveries.availableAt))
    .limit(BATCH);

  for (const { id } of queued) {
    const [delivery] = await db
      .update(growthReportDeliveries)
      .set({
        attemptCount: sql`${growthReportDeliveries.attemptCount} + 1`,
        availableAt: sql`${now.toISOString()}::timestamptz + interval '10 minutes' * power(2, ${growthReportDeliveries.attemptCount})`,
      })
      .where(and(eq(growthReportDeliveries.id, id), due))
      .returning();
    if (!delivery) continue; // Another process took it.

    const finish = (values: Partial<typeof growthReportDeliveries.$inferInsert>) =>
      db
        .update(growthReportDeliveries)
        .set(values)
        .where(eq(growthReportDeliveries.id, delivery.id));

    try {
      const { orgId, userId, reportId } = delivery;
      const email = await lookUpEmail(orgId, userId);
      if (!email) {
        await finish({ status: "skipped", errorCode: "no_verified_member_email" });
        await db
          .delete(growthReportSubscribers)
          .where(
            and(
              eq(growthReportSubscribers.orgId, orgId),
              eq(growthReportSubscribers.userId, userId),
            ),
          );
        continue;
      }
      const [report] = await db
        .select()
        .from(growthReportSnapshots)
        .where(and(eq(growthReportSnapshots.id, reportId), eq(growthReportSnapshots.orgId, orgId)));
      if (!report) continue; // Purged meanwhile; the delivery went with it.

      await send({ to: email, ...composeReportEmail(report, consoleUrl) });
      await finish({ status: "sent", sentAt: new Date(), errorCode: null });
      summary.done += 1;
    } catch (error) {
      summary.failed += 1;
      const code = error instanceof EmailError ? error.code : "recipient_lookup";
      const giveUp =
        delivery.attemptCount >= MAX_ATTEMPTS || (error instanceof EmailError && !error.retry);
      await finish({ errorCode: code, ...(giveUp ? { status: "failed" } : {}) });
    }
  }
  return summary;
}
