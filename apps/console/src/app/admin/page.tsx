import type { Metadata } from "next";
import { requireAdmin } from "@nexora/auth/server";
import { listCustomers } from "@nexora/admin";
import { Page, PageHeader } from "@nexora/ui";
import { AdminNav } from "./admin-nav";
import { CustomerTable } from "./customer-table";

export const metadata: Metadata = {
  title: "Admin — Customer accounts",
};

export default async function AdminCustomersPage() {
  await requireAdmin();

  let customers;
  let dbError: string | null = null;
  try {
    customers = await listCustomers();
  } catch {
    dbError = "Database or Clerk API not reachable — can't load the customer list right now.";
  }

  return (
    <Page>
      <PageHeader
        eyebrow="Visible to NEXORA staff only"
        title="Customer accounts"
        description={
          <>
            Everyone who signs up for NEXORA appears here as a customer. Being on this list gives no
            access to the staff area. It shows every organisation, its plan, and this period&rsquo;s
            usage per product. Suspending a product here is independent of billing: it stops access
            regardless of what the customer is paying for.
          </>
        }
      />
      <AdminNav current="/admin" />

      <div className="mt-8">
        {dbError ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
            {dbError}
          </div>
        ) : customers && customers.length > 0 ? (
          <CustomerTable customers={customers} />
        ) : (
          <div className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
            No customer organisations yet.
          </div>
        )}
      </div>
    </Page>
  );
}
