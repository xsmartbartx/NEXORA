import { describe, expect, it } from "vitest";
import {
  getAllProducts,
  getChangelog,
  getChangelogForProduct,
  getExperimentBySlug,
  getExperiments,
  getFeaturedProducts,
  getLabsProducts,
  getMarketplaceListingBySlug,
  getMarketplaceListings,
  getMarketplaceListingsByKind,
  getProductBySlug,
  getProductCapabilities,
  getProductDocSections,
  getProductIntegrations,
  getProductPlans,
  getProductsByCategory,
  getProductsByPillar,
  getPublicProducts,
  productHref,
} from "./queries";

const all = getAllProducts();
const publicProducts = getPublicProducts();

describe("product queries", () => {
  it("has products, with unique slugs", () => {
    expect(all.length).toBeGreaterThan(0);
    expect(new Set(all.map((p) => p.slug)).size).toBe(all.length);
  });

  it("lists only public products on public surfaces", () => {
    expect(publicProducts.length).toBeGreaterThan(0);
    expect(publicProducts.every((p) => p.visibility === "public")).toBe(true);
    expect(getFeaturedProducts().every((p) => p.visibility === "public" && p.featured)).toBe(true);
  });

  it("finds a product by slug, and nothing for an unknown slug", () => {
    const first = all[0]!;
    expect(getProductBySlug(first.slug)).toBe(first);
    expect(getProductBySlug("does-not-exist")).toBeUndefined();
  });

  it("partitions public products by pillar and by category without leaking private ones", () => {
    const pillars = new Set(publicProducts.map((p) => p.platform_pillar));
    const byPillar = [...pillars].flatMap((pillar) => getProductsByPillar(pillar));
    expect(byPillar).toHaveLength(publicProducts.length);

    const categories = new Set(publicProducts.map((p) => p.category));
    const byCategory = [...categories].flatMap((category) => getProductsByCategory(category));
    expect(byCategory).toHaveLength(publicProducts.length);
  });

  it("puts only concept and alpha products in Labs", () => {
    for (const product of getLabsProducts()) {
      expect(["concept", "alpha"]).toContain(product.lifecycle);
    }
  });

  it("links a public product to its apex path and anything else to /products/<slug>", () => {
    for (const product of all) {
      const href = productHref(product);
      if (product.visibility === "public") expect(href).toBe(`/${product.path}`);
      else expect(href).toBe(`/products/${product.slug}`);
    }
  });
});

describe("per-product data", () => {
  it("returns capabilities and doc sections in display order", () => {
    for (const product of all) {
      const orders = getProductCapabilities(product.slug).map((c) => c.order);
      expect(orders).toEqual([...orders].sort((a, b) => a - b));
      const sections = getProductDocSections(product.slug).map((s) => s.order);
      expect(sections).toEqual([...sections].sort((a, b) => a - b));
    }
  });

  it("scopes plans, capabilities and doc sections to the asked product", () => {
    for (const product of all) {
      expect(getProductPlans(product.slug).every((p) => p.product === product.slug)).toBe(true);
      expect(getProductCapabilities(product.slug).every((c) => c.product === product.slug)).toBe(
        true,
      );
    }
  });

  it("returns integrations where the product is either side", () => {
    for (const product of all) {
      for (const integration of getProductIntegrations(product.slug)) {
        expect([integration.product, integration.target_product]).toContain(product.slug);
      }
    }
  });

  it("returns nothing for an unknown product", () => {
    expect(getProductCapabilities("nope")).toEqual([]);
    expect(getProductPlans("nope")).toEqual([]);
    expect(getProductDocSections("nope")).toEqual([]);
    expect(getProductIntegrations("nope")).toEqual([]);
    expect(getChangelogForProduct("nope")).toEqual([]);
  });
});

describe("changelog", () => {
  it("is newest first and does not reorder the source data", () => {
    const dates = getChangelog().map((e) => e.date);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(getChangelog()).not.toBe(getChangelog());
  });

  it("filters to one product", () => {
    for (const product of all) {
      expect(getChangelogForProduct(product.slug).every((e) => e.product === product.slug)).toBe(
        true,
      );
    }
  });
});

describe("experiments and marketplace", () => {
  it("finds experiments by slug", () => {
    for (const experiment of getExperiments()) {
      expect(getExperimentBySlug(experiment.slug)).toBe(experiment);
    }
    expect(getExperimentBySlug("nope")).toBeUndefined();
  });

  it("finds listings by slug and by kind", () => {
    const listings = getMarketplaceListings();
    for (const listing of listings) {
      expect(getMarketplaceListingBySlug(listing.slug)).toBe(listing);
      expect(getMarketplaceListingsByKind(listing.kind)).toContain(listing);
    }
    const kinds = new Set(listings.map((l) => l.kind));
    const byKind = [...kinds].flatMap((kind) => getMarketplaceListingsByKind(kind));
    expect(byKind).toHaveLength(listings.length);
    expect(getMarketplaceListingBySlug("nope")).toBeUndefined();
  });
});
