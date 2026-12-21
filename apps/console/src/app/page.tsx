import Link from "next/link";
import { getAllProducts } from "@nexora/registry";
import { requireOrg } from "@nexora/auth/server";
import { getOrgPlan, PRODUCT_IDS, type Plan } from "@nexora/billing";
import type { AuditEvent } from "@nexora/database";
import { platformLinks } from "@nexora/shell";
import { listOrgEvents } from "@nexora/telemetry";
import { Alert, Badge, buttonVariants, Page, PageHeader, Section, StatCard } from "@nexora/ui";
import { ActivityList } from "@/components/activity-list";
import { ProductCard } from "@/components/product-card";
import { listApiKeys } from "./api-keys/actions";
import { LifecycleBadge } from "./products/lifecycle-badge";

const RECENT_EVENTS = 5;

interface OverviewData {
  /** By product slug. */
  plans: Map<string, Plan>;
  activeKeyCount: number;
  events: AuditEvent[];
}

// Data fetching stays out of JSX — see the same note on the Billing and
// Analytics pages (react-hooks/error-boundaries).
async function loadOverviewData(orgId: string): Promise<OverviewData | null> {
  try {
    const [plans, keys, events] = await Promise.all([
      Promise.all(
        PRODUCT_IDS.map(async (product) => [product, await getOrgPlan(orgId, product)] as const),
      ),
      listApiKeys(),
      listOrgEvents(orgId, RECENT_EVENTS),
    ]);
    return {
      plans: new Map<string, Plan>(plans),
      activeKeyCount: keys.filter((k) => !k.revokedAt).length,
      events,
    };
  } catch {
    return null;
  }
}

export default async function ConsoleOverview() {
  const { orgId, orgSlug } = await requireOrg();
  const products = getAllProducts();
  const overview = await loadOverviewData(orgId);
  const upgraded = overview
    ? [...overview.plans.values()].filter((plan) => plan.id !== "free").length
    : null;

  return (
    <Page>
      <PageHeader
        title={orgSlug ?? "Your organisation"}
        description="Your products, plans and recent activity in one place."
        actions={
          <>
            <a
              href={platformLinks().status}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              Platform status
            </a>
            <Link href="/api-keys" className={buttonVariants({ size: "sm" })}>
              Create API key
            </Link>
          </>
        }
      />

      {overview ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <StatCard
            label="Products above the Free plan"
            value={`${upgraded} of ${overview.plans.size}`}
            note={
              <Link href="/billing" className="text-link hover:underline">
                Manage billing
              </Link>
            }
          />
          <StatCard
            label="Active API keys"
            value={overview.activeKeyCount}
            note={
              <Link href="/api-keys" className="text-link hover:underline">
                Manage keys
              </Link>
            }
          />
          <StatCard
            label="Products you can open"
            value={
              products.filter((p) => p.lifecycle !== "concept" && p.lifecycle !== "alpha").length
            }
            note={
              <Link href="/products" className="text-link hover:underline">
                See all products
              </Link>
            }
          />
        </div>
      ) : (
        <Alert className="mt-8">
          Plans, keys and activity can&rsquo;t be loaded right now. Try again in a minute.
        </Alert>
      )}

      <Section title="Products">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {products.map((product) => {
            const plan = overview?.plans.get(product.slug);
            return (
              <ProductCard
                key={product.id}
                product={product}
                badge={
                  plan ? (
                    <Badge variant={plan.id === "free" ? "neutral" : "brand"}>{plan.name}</Badge>
                  ) : (
                    <LifecycleBadge lifecycle={product.lifecycle} />
                  )
                }
              />
            );
          })}
        </div>
      </Section>

      {overview ? (
        <Section
          title="Recent activity"
          action={
            <Link href="/usage" className="text-sm font-medium text-link hover:underline">
              View all
            </Link>
          }
        >
          <ActivityList
            events={overview.events}
            empty="Nothing yet. Activity appears here as soon as your organisation uses a product or an API key."
          />
        </Section>
      ) : null}
    </Page>
  );
}
