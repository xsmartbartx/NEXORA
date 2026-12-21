import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { requireAdmin } from "@nexora/auth/server";
import { getCustomer } from "@nexora/admin";
import { Badge, Page, PageHeader } from "@nexora/ui";
import { ActivityList } from "@/components/activity-list";
import { ProductControl } from "./product-control";

export const metadata: Metadata = {
  title: "Admin — Customer",
};

export default async function AdminCustomerPage({ params }: PageProps<"/admin/[orgId]">) {
  await requireAdmin();
  const { orgId } = await params;

  const customer = await getCustomer(orgId);
  if (!customer) notFound();

  return (
    <Page>
      <Link href="/admin" className="text-sm text-link hover:underline">
        ← All customers
      </Link>

      <div className="mt-4">
        <PageHeader
          eyebrow="NEXORA Staff"
          title={customer.name}
          description={
            <span className="font-mono">
              {customer.orgId} · {customer.slug}
            </span>
          }
          actions={customer.products.map((usage) => (
            <Badge key={usage.product.slug} variant="brand">
              {usage.product.name}: {usage.plan.name}
            </Badge>
          ))}
        />
      </div>

      {(() => {
        const stripeCustomerId = customer.products.find(
          (usage) => usage.subscription?.stripeCustomerId,
        )?.subscription?.stripeCustomerId;
        return stripeCustomerId ? (
          <a
            href={`https://dashboard.stripe.com/customers/${stripeCustomerId}`}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-block text-sm text-link hover:underline"
          >
            View in Stripe →
          </a>
        ) : null;
      })()}

      <div className="mt-10">
        <h2 className="text-base font-semibold">Product access</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Independent of plan — suspending here blocks the product even if the customer&rsquo;s plan
          would otherwise allow it.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {customer.products.map((usage) => (
            <ProductControl
              key={usage.product.slug}
              orgId={customer.orgId}
              usage={usage}
              suspension={customer.suspensions.get(usage.product.slug)}
            />
          ))}
        </div>
      </div>

      <div className="mt-10">
        <h2 className="text-base font-semibold">Members ({customer.members.length})</h2>
        <div className="mt-4 flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
          {customer.members.map((member) => (
            <div key={member.userId} className="flex items-center justify-between gap-4 p-4">
              <div>
                <p className="text-sm font-medium">{member.name}</p>
                {member.email ? (
                  <p className="text-xs text-muted-foreground">{member.email}</p>
                ) : null}
              </div>
              <Badge variant="neutral">{member.role.replace("org:", "")}</Badge>
            </div>
          ))}
          {customer.members.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">No members.</p>
          ) : null}
        </div>
      </div>

      <div className="mt-10">
        <h2 className="text-base font-semibold">Recent activity</h2>
        <div className="mt-4">
          <ActivityList events={customer.recentEvents} empty="No activity yet." />
        </div>
      </div>
    </Page>
  );
}
