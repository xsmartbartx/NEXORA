import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");

/** The declarations inside the first `{ … }` after `selector`, as a name → value map. */
function declarations(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  expect(start, `${selector} is in tokens.css`).toBeGreaterThan(-1);
  const body = css.slice(start + selector.length + 2, css.indexOf("}", start));
  const entries = body
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split(";")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const colon = line.indexOf(":");
      return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()] as const;
    });
  return Object.fromEntries(entries);
}

describe("tokens.css", () => {
  const dark = declarations(":root");
  const chosenLight = declarations(':root[data-nx-theme="light"]');
  const deviceLight = declarations(':root:not([data-nx-theme="dark"])');

  it("has the same light palette for a Light choice and for a light device on System", () => {
    expect(chosenLight).toEqual(deviceLight);
    expect(chosenLight["color-scheme"]).toBe("light");
  });

  it("gives every colour of the dark default a light value", () => {
    const colours = Object.keys(dark).filter(
      (name) => name.startsWith("--") && !name.startsWith("--font") && name !== "--radius",
    );
    expect(colours.length).toBeGreaterThan(15);
    for (const name of colours) expect(chosenLight, name).toHaveProperty(name);
  });

  it("switches on the device only when the visitor has not chosen Dark", () => {
    expect(css).toMatch(
      /@media \(prefers-color-scheme: light\) \{\s*:root:not\(\[data-nx-theme="dark"\]\) \{/,
    );
    expect(css).not.toMatch(/@media \(prefers-color-scheme: light\) \{\s*:root \{/);
  });
});
