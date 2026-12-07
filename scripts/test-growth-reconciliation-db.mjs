import postgres from "postgres";
import { randomUUID } from "node:crypto";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const sql = postgres(url, { max: 1, prepare: false });
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const expectRejected = async (label, operation) => {
  let rejected = false;
  try { await operation(); } catch { rejected = true; }
  assert(rejected, `expected database to reject: ${label}`);
  process.stdout.write(`PASS ${label}\n`);
};

try {
  const orgId = `org_test_${randomUUID().replaceAll("-", "")}`;
  const otherOrgId = `org_test_${randomUUID().replaceAll("-", "")}`;
  const invoiceRunId = randomUUID();
  const adjustmentRunId = randomUUID();
  const parentRunId = randomUUID();
  const childRunId = randomUUID();
  const windowStart = new Date("2026-01-01T00:00:00.000Z");
  const windowEnd = new Date("2026-02-01T00:00:00.000Z");

  await sql.begin(async (tx) => {
    await tx`
      INSERT INTO growth_revenue_reconciliation_runs
        (id, org_id, stream, window_start, window_end, schedule_key, status, finished_at, recovery_of_run_id)
      VALUES
        (${invoiceRunId}, ${orgId}, 'invoice_paid', ${windowStart}, ${windowEnd}, ${"test:invoice:" + invoiceRunId}, 'queued', NULL, NULL),
        (${adjustmentRunId}, ${orgId}, 'revenue_adjustment', ${windowStart}, ${windowEnd}, ${"test:adjustment:" + adjustmentRunId}, 'queued', NULL, NULL),
        (${parentRunId}, ${orgId}, 'invoice_paid', ${windowStart}, ${windowEnd}, ${"test:parent:" + parentRunId}, 'failed', now(), NULL),
        (${childRunId}, ${orgId}, 'invoice_paid', ${windowStart}, ${windowEnd}, ${"test:child:" + childRunId}, 'queued', NULL, ${parentRunId})
    `;
    await tx`
      INSERT INTO growth_revenue_reconciliation_checkpoints (org_id, run_id, stream)
      VALUES
        (${orgId}, ${invoiceRunId}, 'invoice_paid'),
        (${orgId}, ${adjustmentRunId}, 'revenue_adjustment'),
        (${orgId}, ${childRunId}, 'invoice_paid')
    `;
  });

  const lineage = await sql`
    SELECT child.recovery_of_run_id
    FROM growth_revenue_reconciliation_runs child
    JOIN growth_revenue_reconciliation_runs parent
      ON parent.org_id = child.org_id AND parent.id = child.recovery_of_run_id
    WHERE child.id = ${childRunId}
  `;
  assert(lineage.length === 1 && lineage[0].recovery_of_run_id === parentRunId,
    "recovery lineage must reference a parent run in the same tenant");
  process.stdout.write("PASS tenant-scoped recovery lineage\n");

  await expectRejected("duplicate tenant/stream/schedule key", () =>
    sql`INSERT INTO growth_revenue_reconciliation_runs
      (org_id, stream, window_start, window_end, schedule_key)
      VALUES (${orgId}, 'invoice_paid', ${windowStart}, ${windowEnd}, ${"test:invoice:" + invoiceRunId})`);
  await expectRejected("cross-tenant recovery parent reference", () =>
    sql`INSERT INTO growth_revenue_reconciliation_runs
      (org_id, stream, window_start, window_end, schedule_key, recovery_of_run_id)
      VALUES (${otherOrgId}, 'invoice_paid', ${windowStart}, ${windowEnd},
        ${"test:cross-tenant:" + randomUUID()}, ${parentRunId})`);
  await expectRejected("immutable recovery lineage", () =>
    sql`UPDATE growth_revenue_reconciliation_runs SET recovery_of_run_id = NULL WHERE id = ${childRunId}`);
  await expectRejected("immutable schedule key", () =>
    sql`UPDATE growth_revenue_reconciliation_runs SET schedule_key = 'test:rebound' WHERE id = ${invoiceRunId}`);

  await sql`
    INSERT INTO growth_revenue_reconciliation_source_invoices
      (org_id, run_id, stripe_invoice_id, stripe_subscription_id, amount_paid_minor,
       currency, invoice_created_at, paid_at, source_snapshot_at)
    VALUES (${orgId}, ${invoiceRunId}, ${"in_test_" + randomUUID().replaceAll("-", "")},
      'sub_test_verified', 1234, 'usd', ${windowStart}, ${windowStart}, now())
  `;
  const invoiceRow = await sql`
    SELECT id FROM growth_revenue_reconciliation_source_invoices
    WHERE org_id = ${orgId} AND run_id = ${invoiceRunId}
  `;
  assert(invoiceRow.length === 1, "source invoice staging insert must persist");
  await expectRejected("append-only source invoice update", () =>
    sql`UPDATE growth_revenue_reconciliation_source_invoices SET amount_paid_minor = 9999 WHERE id = ${invoiceRow[0].id}`);
  await expectRejected("append-only source invoice delete", () =>
    sql`DELETE FROM growth_revenue_reconciliation_source_invoices WHERE id = ${invoiceRow[0].id}`);

  await sql`
    INSERT INTO growth_revenue_reconciliation_source_adjustments
      (org_id, run_id, stripe_object_id, stripe_invoice_id, adjustment_type, status,
       amount_minor, currency, occurred_at, source_snapshot_at)
    VALUES (${orgId}, ${adjustmentRunId}, ${"re_test_" + randomUUID().replaceAll("-", "")},
      'in_test_verified', 'refund', 'succeeded', 200, 'usd', ${windowStart}, now())
  `;
  const adjustmentRow = await sql`
    SELECT id FROM growth_revenue_reconciliation_source_adjustments
    WHERE org_id = ${orgId} AND run_id = ${adjustmentRunId}
  `;
  assert(adjustmentRow.length === 1, "source adjustment staging insert must persist");
  await expectRejected("append-only source adjustment update", () =>
    sql`UPDATE growth_revenue_reconciliation_source_adjustments SET amount_minor = 999 WHERE id = ${adjustmentRow[0].id}`);
  await expectRejected("append-only source adjustment delete", () =>
    sql`DELETE FROM growth_revenue_reconciliation_source_adjustments WHERE id = ${adjustmentRow[0].id}`);

  await sql`
    UPDATE growth_revenue_reconciliation_checkpoints
    SET pages_scanned = 2, records_scanned = 10
    WHERE org_id = ${orgId} AND run_id = ${invoiceRunId}
  `;
  await expectRejected("checkpoint progress cannot move backwards", () =>
    sql`UPDATE growth_revenue_reconciliation_checkpoints
      SET pages_scanned = 1, records_scanned = 9
      WHERE org_id = ${orgId} AND run_id = ${invoiceRunId}`);

  await sql`
    INSERT INTO growth_revenue_refund_status_events
      (org_id, stripe_event_id, stripe_object_id, stripe_invoice_id, status,
       amount_minor, currency, occurred_at, received_at)
    VALUES
      (${orgId}, ${"evt_test_" + randomUUID().replaceAll("-", "")},
       ${"re_test_" + randomUUID().replaceAll("-", "")}, 'in_test_verified',
       'succeeded', 200, 'usd', ${windowStart}, now())
  `;
  const refundEvent = await sql`
    SELECT id FROM growth_revenue_refund_status_events WHERE org_id = ${orgId}
  `;
  assert(refundEvent.length === 1, "refund lifecycle event insert must persist");
  await expectRejected("append-only refund lifecycle update", () =>
    sql`UPDATE growth_revenue_refund_status_events SET status = 'pending' WHERE id = ${refundEvent[0].id}`);
  await expectRejected("append-only refund lifecycle delete", () =>
    sql`DELETE FROM growth_revenue_refund_status_events WHERE id = ${refundEvent[0].id}`);

  await expectRejected("terminal reconciliation run cannot be reopened", () =>
    sql`UPDATE growth_revenue_reconciliation_runs
      SET status = 'queued', finished_at = NULL WHERE id = ${parentRunId}`);

  process.stdout.write("PASS reconciliation database invariants\n");
} finally {
  await sql.end();
}
