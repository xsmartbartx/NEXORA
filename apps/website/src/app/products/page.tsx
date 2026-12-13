import type { Metadata } from "next";
import Link from "next/link";
import { getNavModel } from "@nexora/chrome";
import { categoryLabels, type ProductCategory } from "@nexora/registry";
import { ProductFamily } from "@/components/product-family";
import { chromeConfig } from "@/lib/chrome-config";
import { countWord } from "@/lib/format";

export const metadata: Metadata = {
  title: "All products",
  description: "Every NEXORA product, in one registry-driven catalogue.",
};

const categories = Object.keys(categoryLabels) as ProductCategory[];

function isCategory(value: string): value is ProductCategory {
  return categories.includes(value as ProductCategory);
}

export default async function ProductsPage(props: PageProps<"/products">) {
  const searchParams = await props.searchParams;
  const rawCategory = searchParams.category;
  const activeCategory =
    typeof rawCategory === "string" && isCategory(rawCategory) ? rawCategory : null;

  const model = getNavModel(chromeConfig);
  const shown = model.categories.filter(
    (category) => !activeCategory || category.id === activeCategory,
  );
  const count = shown.reduce((total, category) => total + category.products.length, 0);

  const chip = (label: string, href: string, current: boolean) => (
    <li key={href}>
      <Link
        href={href}
        aria-current={current ? "page" : undefined}
        className={
          current
            ? "inline-flex min-h-9 items-center rounded-full bg-nx-fg px-4 text-sm font-medium text-nx-bg"
            : "inline-flex min-h-9 items-center rounded-full bg-nx-fill-secondary px-4 text-sm font-medium text-nx-fg hover:bg-nx-fill-secondary-hover"
        }
      >
        {label}
      </Link>
    </li>
  );

  return (
    <>
      <section className="p-hero" data-nx-surface="light" aria-labelledby="products-title">
        <div className="nx-container center">
          <p className="t-eyebrow">Products</p>
          <h1 className="t-display-2 mt-3" id="products-title">
            All products.
          </h1>
          <p className="t-lead mt-6">
            Security, AI, developer and cloud tools on one platform, rendered directly from the
            product registry.
          </p>
          <nav aria-label="Filter by category" className="mt-8">
            <ul className="flex flex-wrap justify-center gap-2">
              {chip("All", "/products", !activeCategory)}
              {model.categories.map((category) =>
                chip(
                  category.label,
                  `/products?category=${category.id}`,
                  activeCategory === category.id,
                ),
              )}
            </ul>
          </nav>
        </div>
      </section>

      <section className="section" data-nx-surface="grey" aria-labelledby="catalogue-title">
        <div className="nx-container">
          <h2 className="t-headline" id="catalogue-title">
            {count > 0
              ? `${countWord(count)} ${count === 1 ? "product" : "products"}${
                  activeCategory ? ` in ${categoryLabels[activeCategory]}` : ""
                }.`
              : `No public product${activeCategory ? ` in ${categoryLabels[activeCategory]}` : ""} yet.`}
          </h2>
          {count > 0 ? (
            <ProductFamily categories={shown} />
          ) : (
            <p className="t-lead mt-6">
              <Link className="link-more" href="/labs">
                See what is in Labs
              </Link>
            </p>
          )}
          <div className="links-row">
            <Link className="link-more" href="/pricing">
              Compare plans
            </Link>
            <Link className="link-more" href="/labs">
              Labs
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
