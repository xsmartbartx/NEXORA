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

describe("vendored chrome tokens", () => {
  it("scopes the page-level token selectors to the custom elements", async () => {
    // @ts-expect-error plain ESM script without types
    const { scopeTokens } = await import("../scripts/vendor-css.mjs");
    const css = scopeTokens(
      ':root,\n[data-nx-surface="light"] { --nx-bg: 0 0% 100%; }\n[data-nx-theme="dark"],\n[data-nx-theme="dark"] [data-nx-surface="light"] { --nx-bg: 0 0% 0%; }\n@media (min-width: 640px) {\n  :root { --nx-gutter: 24px; }\n}',
    );
    expect(css).not.toMatch(/:root/);
    expect(css).toContain(':is(nexora-bar, nexora-footer),\n[data-nx-surface="light"] {');
    expect(css).toContain(
      '[data-nx-theme="dark"] :is(nexora-bar, nexora-footer),\n[data-nx-theme="dark"] [data-nx-surface="light"] {',
    );
    expect(css).toContain(":is(nexora-bar, nexora-footer) { --nx-gutter: 24px; }");
  });
});

describe("vendored chrome dark lock", () => {
  it('repeats the dark-theme rules inside an element with theme="dark"', async () => {
    // @ts-expect-error plain ESM script without types
    const { addDarkLock } = await import("../scripts/vendor-css.mjs");
    const css = addDarkLock(
      '[data-nx-theme="dark"] :is(nexora-bar, nexora-footer),\n[data-nx-theme="dark"] [data-nx-surface="grey"] { --nx-bg: 0 0% 0%; }\n.nx-footer { color: red; }',
    );
    expect(css).toContain(':is(nexora-bar, nexora-footer)[theme="dark"],');
    expect(css).toContain(
      ':is(nexora-bar, nexora-footer)[theme="dark"] [data-nx-surface="grey"] {',
    );
    expect(css).toContain(".nx-footer {");
  });
});

describe("vendored chrome class names", () => {
  it("renames the generic classes in CSS and in component strings, not module paths", async () => {
    // @ts-expect-error plain ESM script without types
    const { prefixCssClasses, prefixSourceClasses } = await import("../scripts/vendor-css.mjs");
    expect(
      prefixCssClasses(".btn.btn-primary:hover, .nx-topbar .badge, .btn-like2 { opacity: .5 }"),
    ).toBe(".nxc-btn.nxc-btn-primary:hover, .nx-topbar .nxc-badge, .btn-like2 { opacity: .5 }");
    expect(
      prefixSourceClasses(
        'import { X } from "./code-panel";\n<a className="btn btn-primary nx-x" />; `skip-link ${a}`',
      ),
    ).toBe(
      'import { X } from "./code-panel";\n<a className="nxc-btn nxc-btn-primary nx-x" />; `nxc-skip-link ${a}`',
    );
  });
});
