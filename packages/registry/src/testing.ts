import type { Product } from "./types";

/**
 * For tests only (`@nexora/registry/testing`), never exported from the main entry: made-up
 * records no public surface may list. Whatever stage the real products are at, there is always
 * something here that has to stay hidden. Use it to mock `data/products`:
 *
 *   vi.mock("<path to>/registry/src/data/products", async (importOriginal) =>
 *     (await import("@nexora/registry/testing")).withHiddenProducts(await importOriginal()),
 *   );
 */
const hiddenStages: Record<string, Pick<Product, "lifecycle" | "visibility">> = {
  "public-alpha": { lifecycle: "alpha", visibility: "public" },
  "internal-alpha": { lifecycle: "alpha", visibility: "internal" },
  "internal-beta": { lifecycle: "beta", visibility: "internal" },
};

export const hiddenSlugs = Object.keys(hiddenStages);

/** The products module with the made-up hidden records added after the real ones. */
export function withHiddenProducts({ products }: { products: Product[] }): {
  products: Product[];
} {
  const hidden = Object.entries(hiddenStages).map(([slug, stage]) => ({
    ...products[0]!,
    id: `prod_${slug}`,
    slug,
    path: slug,
    name: slug,
    short_name: slug,
    health_source: `https://${slug}.example.test/healthz`,
    ...stage,
  }));
  return { products: [...products, ...hidden] };
}
