import { describe, expect, it, vi } from "vitest";
import { getAllProducts, getPublicProducts } from "@nexora/registry";
import { hiddenSlugs } from "@nexora/registry/testing";
import { components } from "./components";

// Adds made-up alpha and internal records, so there is always something that must stay hidden.
vi.mock("../../../../packages/registry/src/data/products", async (importOriginal) =>
  (await import("@nexora/registry/testing")).withHiddenProducts(await importOriginal()),
);

const products = components.filter((component) => component.category === "products");

describe("status components", () => {
  it("lists every public beta or production product that declares a health source", () => {
    const expected = getPublicProducts().filter(
      (p) => p.health_source && (p.lifecycle === "beta" || p.lifecycle === "production"),
    );
    expect(expected.length).toBeGreaterThan(0);
    for (const product of expected) {
      expect(products).toContainEqual(expect.objectContaining({ checkUrl: product.health_source }));
    }
  });

  it("keeps alpha and internal products off the public page", () => {
    const hidden = getAllProducts().filter(
      (p) => p.visibility !== "public" || (p.lifecycle !== "beta" && p.lifecycle !== "production"),
    );
    expect(hidden.map((p) => p.slug)).toEqual(expect.arrayContaining(hiddenSlugs));
    for (const product of hidden) {
      expect(products.map((component) => component.name)).not.toContain(product.short_name);
      if (product.health_source) {
        expect(products.map((component) => component.checkUrl)).not.toContain(
          product.health_source,
        );
      }
    }
  });

  it("probes each product at its registry health source", () => {
    const byName = new Map(products.map((component) => [component.name, component.checkUrl]));
    expect(byName.get("CSPM")).toBe("https://api.cspm.onenexora.com/api/healthz");
    expect(byName.get("OmniFlow")).toBe("https://omniflow.onenexora.com/healthz");
    // Vigilo's site and API are separate apps, so both stay probed, as before.
    expect(byName.get("Vigilo")).toBe("https://vigilo.onenexora.com");
    expect(byName.get("Vigilo API")).toBe("https://vigilo-api.onenexora.com/healthz");
  });

  it("gives every component a unique name and an https check URL", () => {
    const names = components.map((component) => component.name);
    expect(new Set(names).size).toBe(names.length);
    for (const component of components) {
      if (component.checkUrl) expect(component.checkUrl).toMatch(/^https:\/\//);
    }
  });
});
