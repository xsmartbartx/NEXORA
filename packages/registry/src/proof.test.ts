import { describe, expect, it } from "vitest";
import { productProofs } from "./data/proof";
import { getProductBySlug, getPublicProductProofs, getPublicProducts } from "./queries";

describe("product proof records", () => {
  it("belong to real products, one record each", () => {
    const slugs = productProofs.map((proof) => proof.product);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(getProductBySlug(slug), slug).toBeDefined();
  });

  it("cover every public product", () => {
    expect(getPublicProductProofs().map(({ product }) => product.slug)).toEqual(
      getPublicProducts().map((product) => product.slug),
    );
  });

  it("always state their limits, method, source and date", () => {
    for (const proof of productProofs) {
      expect(proof.limits.length, proof.product).toBeGreaterThan(40);
      expect(proof.method.length, proof.product).toBeGreaterThan(20);
      expect(proof.source.repo, proof.product).toMatch(/^xsmartbartx\//);
      expect(proof.measured_at, proof.product).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("call a test-suite-only record what it is", () => {
    for (const proof of productProofs.filter((p) => p.kind === "tests")) {
      expect(proof.headline_label, proof.product).toMatch(/tests pass/);
    }
  });

  it("only publish passing test suites", () => {
    for (const proof of productProofs) {
      expect(proof.tests.failed, proof.product).toBe(0);
      expect(proof.tests.passed, proof.product).toBeGreaterThan(0);
    }
  });

  it("pin external results to the commit they were measured on", () => {
    for (const proof of productProofs) {
      if (proof.source.repo !== "xsmartbartx/NEXORA") {
        expect(proof.source.commit, proof.product).toMatch(/^[0-9a-f]{7,40}$/);
      } else {
        expect(proof.measured, proof.product).toBeDefined();
      }
    }
  });
});
