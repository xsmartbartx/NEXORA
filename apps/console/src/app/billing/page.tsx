import type { Metadata } from "next";
import Link from "next/link";
import { requireOrg } from "@nexora/auth/server";
import {
  canDeliverPlan,
  DEFAULT_TIER,
  EXTERNALLY_ENFORCED_PRODUCT_IDS,
  getOrgPlan,
  getOrgSubscription,
  getPlansForProduct,
  isComplimentaryOrg,
  PRODUCT_IDS,
  type Plan,
  type ProductId,
} from "@nexora/billing";
import { countOrgEvents, startOfCurrentBillingPeriod } from "@nexora/telemetry";
import { Badge, buttonVariants, cn } from "@nexora/ui";
import type { Subscription } from "@nexora/database";
import { CheckoutButton } from "./checkout-button";
import { openBillingPortal } from "./actions";
import { IndependentProducts } from "./independent-products";

export const metadata: Metadata = {
  title: "Billing",
};

interface ProductBillingData {
  product: ProductId;
  plan: Plan;
  subscription: Subscription | null;
  tiers: Plan[];
  used: number;
  /** Top plan granted by NEXORA (`NEXORA_COMPLIMENTARY_ORG_IDS`), not bought through Stripe. */
  complimentary: boolean;
}

// Data fetching is deliberately kept out of any JSX — React doesn't render
// synchronously, so a try/catch wrapped around JSX construction wouldn't
// actually protect rendering (caught by react-hooks/error-boundaries).
async function loadBillingData(orgId: string): Promise<ProductBillingData[] | null> {
  try {
    const periodStart = startOfCurrentBillingPeriod();
    return await Promise.all(
      PRODUCT_IDS.map(async (product) => {
        const [plan, subscription] = await Promise.all([
          getOrgPlan(orgId, product),
          getOrgSubscription(orgId, product),
        ]);
        const [feature] = Object.keys(plan.limits);
        // Core only sees usage its own products report. Vigilo enforces and counts its
        // scans itself, so a count here would always read 0 and mislead.
        const used =
          feature && !(EXTERNALLY_ENFORCED_PRODUCT_IDS as string[]).includes(product)
            ? await countOrgEvents(orgId, `${feature}.completed`, periodStart)
            : 0;
        return {
          product,
          plan,
          subscription,
          tiers: getPlansForProduct(product),
          used,
          complimentary: isComplimentaryOrg(orgId),
        };
      }),
    );
  } catch {
    return null;
  }
}

export default async function BillingPage(props: PageProps<"/billing">) {
  const { orgId, orgRole } = await requireOrg();
  const data = await loadBillingData(orgId);
  const searchParams = await props.searchParams;
  const checkoutStatus = searchParams.checkout;
  const hasAnySubscription = data?.some((d) => d.subscription) ?? false;

  return (
    <div className="mx-auto max-w-4xl px-6 py-12">
      <span className="text-sm font-medium text-link">Billing</span>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Billing</h1>
      <p className="mt-2 max-w-xl text-muted-foreground">
        Every NEXORA product is billed here, through one Stripe account, and each one independently
        — pick the tier each one needs. Each product&rsquo;s app reads its plan from here.
      </p>

      {checkoutStatus === "success" ? (
        <p className="mt-4 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
          Checkout complete — Stripe&rsquo;s webhook updates your plan within a few seconds.
        </p>
      ) : checkoutStatus === "cancelled" ? (
        <p className="mt-4 rounded-lg border border-border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
          Checkout cancelled — your plan hasn&rsquo;t changed.
        </p>
      ) : null}

      <div className="mt-8">
        {data === null ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
            Database not reachable. Set DATABASE_URL to a real Postgres instance to see billing.
          </div>
        ) : (
          <div className="flex flex-col gap-10">
            {data.map((entry) => (
              <ProductBilling
                key={entry.product}
                data={entry}
                isOrgAdmin={orgRole === "org:admin"}
              />
            ))}
          </div>
        )}
      </div>

      {hasAnySubscription ? (
        <div className="mt-10 border-t border-border pt-6">
          {orgRole === "org:admin" ? (
            <form action={openBillingPortal}>
              <button type="submit" className={cn(buttonVariants({ variant: "secondary" }))}>
                Manage or cancel in Stripe
              </button>
              <p className="mt-2 text-xs text-muted-foreground">
                Change card, download invoices, or cancel any product&rsquo;s subscription — one
                portal for every product above. After cancelling a product you keep it until the end
                of its paid period.
              </p>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">
              Ask an organisation admin to change or cancel a subscription.
            </p>
          )}
        </div>
      ) : null}

      <div className="mt-12 border-t border-border pt-8">
        <h2 className="text-lg font-semibold">Close account</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Deleting your organisation cancels every paid subscription bought here immediately and
          permanently deletes its API keys, usage history and billing state. Admins can do this from
          the organisation settings.
        </p>
        <Link
          href="/organisation"
          className="mt-4 inline-block text-sm font-medium text-destructive hover:underline"
        >
          Go to organisation settings to delete it
        </Link>
      </div>

      <div className="mt-12 border-t border-border pt-8">
        <IndependentProducts />
      </div>
    </div>
  );
}

const productLabel: Record<ProductId, string> = {
  sentinel: "Linegist",
  cspm: "CSPM",
  gateway: "Gateway",
  vigilo: "Vigilo",
  neurawall: "NeuraWall",
  codereviewer: "CodeReviewer",
  omniflow: "OmniFlow",
  aurex: "AUREX",
  prism: "Prism",
};

/** What a plan's limit counts, per product: Core meters scans and calls; every other product enforces its own limit. */
function limitText(product: ProductId, limit: number | null): string {
  if (limit === null) return "Unlimited";
  const n = limit.toLocaleString("en-US");
  if (product === "neurawall") return `${n} node${limit === 1 ? "" : "s"}`;
  if (product === "codereviewer") return `${n} reviews / month`;
  if (product === "omniflow") return `${n} runs / month`;
  if (product === "aurex") return `${n} AI questions / day`;
  if (product === "prism") return `${n} user${limit === 1 ? "" : "s"} per instance`;
  return n;
}

/** Where a product's usage is shown, for products Core does not meter. */
const usageNote: Partial<Record<ProductId, string>> = {
  sentinel: "enforced and shown in Linegist",
  cspm: "enforced and shown in CSPM",
  gateway: "enforced and shown in Gateway",
  neurawall: "enforced and shown in NeuraWall once an installation is linked",
  codereviewer: "for GitHub accounts linked in CodeReviewer, which shows their usage",
  omniflow: "enforced and shown in OmniFlow",
  aurex: "enforced and shown in AUREX",
  prism: "enforced by each Prism instance linked with an API key",
};

const salesEmail = "hello@onenexora.com";

function planBadge(
  complimentary: boolean,
  subscription: Subscription | null,
): { variant: "brand" | "neutral"; label: string } {
  if (complimentary) return { variant: "brand", label: "complimentary" };
  if (subscription) return { variant: "brand", label: subscription.status };
  return { variant: "neutral", label: "free" };
}

function planPeriodText(complimentary: boolean, subscription: Subscription | null): string {
  if (complimentary) return " · granted by NEXORA, no payment needed";
  if (subscription?.currentPeriodEnd) {
    return ` · renews ${subscription.currentPeriodEnd.toLocaleDateString()}`;
  }
  return "";
}

function ProductBilling({ data, isOrgAdmin }: { data: ProductBillingData; isOrgAdmin: boolean }) {
  const { product, plan, subscription, tiers, used, complimentary } = data;
  const [feature] = Object.keys(plan.limits);
  const limit = feature ? plan.limits[feature] : null;
  const badge = planBadge(complimentary, subscription);
  const periodText = planPeriodText(complimentary, subscription);
  const canCheckout = isOrgAdmin && !complimentary;
  // An organisation that already pays can still change its plan (startCheckout sends it to the portal).
  const sellable = subscription !== null || canDeliverPlan(product);

  return (
    <div>
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">{productLabel[product]}</h2>
        <Badge variant={badge.variant}>{badge.label}</Badge>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {plan.name} plan —{" "}
        {usageNote[product]
          ? `${limitText(product, limit)} · ${usageNote[product]}`
          : (EXTERNALLY_ENFORCED_PRODUCT_IDS as string[]).includes(product)
            ? `${limit === null ? "unlimited scans" : `${limit} scans / month`} · usage is shown in ${productLabel[product]}`
            : `${used}${limit === null ? "" : ` / ${limit}`} used this period`}
        {periodText}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {tiers.map((tier) => {
          const isCurrent = tier.id === plan.id;
          const [tierFeature] = Object.keys(tier.limits);
          const tierLimit = tierFeature ? tier.limits[tierFeature] : null;
          return (
            <div
              key={tier.id}
              className={cn(
                "flex flex-col rounded-lg border p-3",
                isCurrent ? "border-primary/60 bg-primary/5" : "border-border",
              )}
            >
              <p className="text-sm font-semibold">{tier.name}</p>
              <p className="mt-1 text-xs text-muted-foreground">{limitText(product, tierLimit)}</p>
              {isCurrent ? (
                <p className="mt-2 text-xs font-medium text-link">Current</p>
              ) : tier.contactSales || (tier.id !== DEFAULT_TIER && !sellable) ? (
                <a
                  href={`mailto:${salesEmail}?subject=${encodeURIComponent(`${productLabel[product]} ${tier.name}`)}`}
                  className="mt-2 text-xs font-medium text-link hover:underline"
                >
                  Contact sales
                </a>
              ) : canCheckout ? (
                <div className="mt-2">
                  <CheckoutButton plan={tier} />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
