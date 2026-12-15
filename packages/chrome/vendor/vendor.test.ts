import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseFallback, parseLinks } from "./attributes";

const script = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "scripts",
  "vendor.mjs",
);

describe("vendored chrome attributes", () => {
  it("keeps only links with a string label and href", () => {
    expect(
      parseLinks('[{"label":"Pricing","href":"/pricing"},{"label":1,"href":"/x"},null,"docs"]'),
    ).toEqual([{ label: "Pricing", href: "/pricing" }]);
  });

  it("reads anything that is not a JSON array as no links", () => {
    expect(parseLinks(null)).toEqual([]);
    expect(parseLinks("{")).toEqual([]);
    expect(parseLinks('{"label":"Pricing"}')).toEqual([]);
  });

  it("falls back to Light unless the page says dark or system", () => {
    expect(parseFallback(null)).toBe("light");
    expect(parseFallback("bogus")).toBe("light");
    expect(parseFallback("system")).toBe("system");
    expect(parseFallback("dark")).toBe("dark");
  });
});

describe("vendored chrome build", () => {
  it("bundles the elements, the CSS and the fonts", () => {
    const run = spawnSync(process.execPath, [script, "--check"], { encoding: "utf8" });
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/vendor: js \d+ KB, css \d+ KB, 14 font files/);
  }, 60_000);
});
