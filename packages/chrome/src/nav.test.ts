import { getAllProducts, getPublicProducts, type Product } from "@nexora/registry";
import { describe, expect, it, vi } from "vitest";
import { getNavJson, getNavModel, getSearchIndex } from "./nav";

/**
 * Made-up records no public surface may list, added to the real registry data: whatever stage the
 * real products are at, there is always something here that has to stay hidden.
 */
vi.mock("../../registry/src/data/products", async (importOriginal) => {
  const { products } = await importOriginal<{ products: Product[] }>();
  const hidden = (slug: string, change: Partial<Product>): Product => ({
    ...products[0]!,
    id: `prod_${slug}`,
    slug,
    path: slug,
    name: slug,
    short_name: slug,
    health_source: `https://${slug}.example.test/healthz`,
    ...change,
  });
  return {
    products: [
      ...products,
      hidden("public-alpha", { lifecycle: "alpha", visibility: "public" }),
      hidden("internal-alpha", { lifecycle: "alpha", visibility: "internal" }),
      hidden("internal-beta", { lifecycle: "beta", visibility: "internal" }),
    ],
  };
});
const hiddenSlugs = ["public-alpha", "internal-alpha", "internal-beta"];

const apexConfig = {
  brand: "NEXORA",
  apexUrl: "",
  consoleUrl: "https://console.example.test",
  accountUrl: "https://account.example.test",
  docsUrl: "https://docs.example.test",
  developersUrl: "https://developers.example.test",
  statusUrl: "https://status.example.test",
};

describe("navigation model", () => {
  const model = getNavModel(apexConfig);
  const products = model.categories.flatMap((category) => category.products);

  it("lists only public products past alpha", () => {
    const listed = new Set(products.map((product) => product.slug));
    for (const product of getPublicProducts()) {
      const expected = !["concept", "alpha", "retired"].includes(product.lifecycle);
      expect(listed.has(product.slug), product.slug).toBe(expected);
    }
    const known = getAllProducts().map((product) => product.slug);
    for (const slug of hiddenSlugs) {
      expect(known).toContain(slug);
      expect(listed.has(slug), slug).toBe(false);
    }
    expect(listed.has("omniflow")).toBe(true);
  });

  it("groups products by category in the spec's order", () => {
    const order = ["security", "ai", "developer", "cloud"];
    const ids = model.categories.map((category) => category.id);
    expect(ids).toEqual(order.filter((id) => ids.includes(id as never)));
  });

  it("orders products within a category as the spec lists them", () => {
    const security = model.categories.find((category) => category.id === "security");
    const slugs = security?.products.map((product) => product.slug) ?? [];
    const expected = ["vigilo", "neurawall", "sentinel", "cspm"].filter((slug) =>
      slugs.includes(slug),
    );
    expect(slugs.slice(0, expected.length)).toEqual(expected);
  });

  it("lists Prism, then OmniFlow, under Cloud", () => {
    const cloud = model.categories.find((category) => category.id === "cloud");
    expect(cloud?.products.map((product) => product.slug)).toEqual(["prism", "omniflow"]);
  });

  it("links each product to its page by path and opens its app in the same site", () => {
    const linegist = products.find((product) => product.slug === "sentinel");
    expect(linegist?.href).toBe("/linegist");
    for (const product of products) {
      expect(product.href).toBe(`/${product.path}`);
      expect(product.openHref).toMatch(/^https:\/\//);
    }
  });

  it("uses absolute apex links when rendered on another host", () => {
    const elsewhere = getNavModel({ ...apexConfig, apexUrl: "https://apex.example.test" });
    expect(elsewhere.homeHref).toBe("https://apex.example.test/");
    expect(elsewhere.categories[0]?.products[0]?.href).toMatch(/^https:\/\/apex\.example\.test\//);
  });

  it("marks no top-level link as always current on the apex", () => {
    expect(model.links.filter((item) => item.current)).toEqual([]);
  });

  it("marks only the app's own section as current on its host", () => {
    const docs = getNavModel({
      ...apexConfig,
      apexUrl: "https://apex.example.test",
      section: "docs",
    });
    expect(docs.links.filter((item) => item.current)).toEqual([
      { label: "Docs", href: "https://docs.example.test", current: true },
    ]);
    // The apex sections keep their paths for search, but as absolute links they never
    // match a path on the docs host (see paths.test.ts).
    for (const item of docs.links.filter((link) => link.match)) {
      expect(item.href).toMatch(/^https:\/\/apex\.example\.test\//);
    }
  });

  it("is plain JSON", () => {
    const json = JSON.parse(getNavJson(apexConfig));
    expect(json.categories).toEqual(JSON.parse(JSON.stringify(model.categories)));
    expect(json.search).toEqual(getSearchIndex(model));
  });

  it("indexes every listed product for search", () => {
    const index = getSearchIndex(model);
    for (const product of products) {
      expect(index.some((entry) => entry.href === product.href)).toBe(true);
    }
  });
});
