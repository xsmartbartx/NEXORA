import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** The custom properties declared inside the first `{ … }` after `selector`. */
function properties(selector: string): string[] {
  const start = css.indexOf(`${selector} {`);
  expect(start, `${selector} is in tokens.css`).toBeGreaterThan(-1);
  const body = css.slice(start + selector.length + 2, css.indexOf("}", start));
  return [...body.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]!);
}

describe("tokens.css", () => {
  it("gives every colour of the dark default a light value for the Light theme", () => {
    const colours = properties(":root").filter(
      (name) => !name.startsWith("--font") && name !== "--radius",
    );
    const light = properties(':root[data-nx-theme="light"]');
    expect(colours.length).toBeGreaterThan(15);
    for (const name of colours) expect(light, name).toContain(name);
  });

  it("follows the visitor's choice, never the device directly (the head script resolves System)", () => {
    expect(css).not.toContain("prefers-color-scheme");
    expect(css).toMatch(/:root\[data-nx-theme="light"\] \{\s*color-scheme: light;/);
  });
});
