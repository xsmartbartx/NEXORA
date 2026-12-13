import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { getAllProducts } from "./queries";

/**
 * Every product gets a public page at onenexora.com/<path>, so a path must
 * never shadow one of the website's own top-level routes.
 */
const websiteAppDir = fileURLToPath(new URL("../../../apps/website/src/app", import.meta.url));

/** Top-level website routes that are not (or not yet) a directory under src/app. */
const RESERVED_PATHS = [
  // Planned or edge-level routes (§8.1 redirects, the API, auth pages).
  "status",
  "developers",
  "api",
  ".well-known",
  "sign-in",
  "sign-up",
  // File-based routes in src/app and Next's own prefix.
  "robots.txt",
  "sitemap.xml",
  "favicon.ico",
  "opengraph-image",
  "twitter-image",
  "_next",
];

/**
 * Directory names that become a top-level URL segment. A route group `(x)` adds
 * no segment, so its children are top-level segments too (groups can nest).
 * Private `_x` folders, parallel `@x` slots and dynamic `[x]` segments add none.
 */
function websiteRouteSegments(dir: string = websiteAppDir): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      if (entry.name.startsWith("(")) return websiteRouteSegments(join(dir, entry.name));
      return /^[[_@]/.test(entry.name) ? [] : [entry.name];
    });
}

const URL_SAFE_PATH = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

describe("product paths", () => {
  const products = getAllProducts();

  it("reads the website's top-level routes", () => {
    // Guards the test itself: a wrong directory would make every collision check pass.
    expect(websiteRouteSegments()).toEqual(expect.arrayContaining(["products", "pricing"]));
  });

  it("gives every product a URL-safe path", () => {
    for (const product of products) {
      expect(product.path, product.slug).toMatch(URL_SAFE_PATH);
    }
  });

  it("gives every product a unique path", () => {
    const paths = products.map((product) => product.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("never collides with a website route or a reserved path", () => {
    const taken = new Set([...websiteRouteSegments(), ...RESERVED_PATHS]);
    const collisions = products.filter((product) => taken.has(product.path));
    expect(collisions.map((product) => product.path)).toEqual([]);
  });

  it("keeps Linegist on the slug that billing and entitlements key on", () => {
    const linegist = products.find((product) => product.id === "prod_sentinel");
    expect(linegist?.slug).toBe("sentinel");
    expect(linegist?.path).toBe("linegist");
  });
});
