import type { Metadata } from "next";
import { BUNDLE_PRODUCT_IDS, getPlansForProduct } from "@nexora/billing/plans";
import { getProductBySlug } from "@nexora/registry";
import { BundleBuilder, type BundleProductPlans } from "./bundle-builder";

export const metadata: Metadata = {
  title: "Bundle Builder",
  description:
    "Pick two or three of Linegist, CSPM and Gateway and check out together for a combined discount instead of subscribing to each one separately.",
};

/** Display names come from the registry (the "sentinel" slug is shown as Linegist). */
const productLabel = (slug: string): string => getProductBySlug(slug)?.short_name ?? slug;

export default function BundlesPage() {
  // Free tiers are excluded — a "bundle" of free plans has nothing to
  // discount or check out. Only the priced tiers make sense here.
  const productsPlans: BundleProductPlans[] = BUNDLE_PRODUCT_IDS.map((product) => ({
    product,
    label: productLabel(product),
    tiers: getPlansForProduct(product)
      .filter((plan) => plan.id !== "free")
      .map((plan) => ({
        id: plan.id,
        name: plan.name,
        monthlyCents: plan.priceCents.month,
        yearlyCents: plan.priceCents.year,
      })),
  }));

  return (
    <div className="mx-auto max-w-4xl px-6 py-20">
      <span className="text-sm font-medium text-link">Bundle Builder</span>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight">Build your NEXORA stack</h1>
      <p className="mt-4 max-w-2xl text-lg text-pretty text-muted-foreground">
        Pick two or three products and check out together — one subscription, one combined price, a
        real discount for buying them at once. Each product still keeps its own tier and quota.
      </p>

      <BundleBuilder products={productsPlans} />
    </div>
  );
}
