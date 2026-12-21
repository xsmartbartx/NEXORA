import type { Metadata } from "next";
import Link from "next/link";
import { categoryLabels, getAllProducts } from "@nexora/registry";
import { requireOrg } from "@nexora/auth/server";
import { buttonVariants, Page, PageHeader } from "@nexora/ui";
import { ProductCard } from "@/components/product-card";
import { LifecycleBadge } from "./lifecycle-badge";

export const metadata: Metadata = {
  title: "Products",
};

export default async function ConsoleProductsPage() {
  await requireOrg();
  // Categories in the registry's own order, each with its products.
  const byCategory = Map.groupBy(getAllProducts(), (product) => product.category);

  return (
    <Page>
      <PageHeader
        title="Products"
        description="Every NEXORA product, what it does and where to open it."
        actions={
          <Link href="/billing" className={buttonVariants({ variant: "secondary", size: "sm" })}>
            Plans and limits
          </Link>
        }
      />
      {[...byCategory].map(([category, products]) => (
        <section key={category} className="mt-10 first-of-type:mt-8">
          <h2 className="text-base font-semibold">{categoryLabels[category]}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                badge={<LifecycleBadge lifecycle={product.lifecycle} />}
              />
            ))}
          </div>
        </section>
      ))}
    </Page>
  );
}
