#!/usr/bin/env node
/**
 * Builds the vendored chrome (ADR-0018) into dist/vendor/, for the product sites outside this
 * monorepo to copy as a whole:
 *
 *   nexora-chrome.js          the <nexora-bar> and <nexora-footer> elements (React inside)
 *   nexora-chrome.css         base for the elements, the tokens (light and dark), the chrome, Inter
 *   nexora-theme.js           the head script, no saved choice = Light (the sites)
 *   nexora-theme-system.js    the same, no saved choice = System (the apps, ADR-0020)
 *   fonts/                    Inter Variable (SIL OFL 1.1) and its licence
 *   README.md                 how to include them
 *
 * `--check` builds in memory only (the test runs it so the bundle cannot rot).
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(pkg, "dist", "vendor");
const check = process.argv.includes("--check");
const require = createRequire(path.join(pkg, "package.json"));
const fontsource = path.dirname(require.resolve("@fontsource-variable/inter/package.json"));

/** Removes `@layer name {` ... `}` wrappers, keeping their rules: a page's own unlayered CSS
 *  would otherwise beat every chrome rule, layered rules always losing to unlayered ones. */
export function unwrapLayers(css) {
  let result = "";
  let i = 0;
  const closers = [];
  let depth = 0;
  while (i < css.length) {
    if (css.startsWith("/*", i)) {
      const end = css.indexOf("*/", i + 2);
      const stop = end === -1 ? css.length : end + 2;
      result += css.slice(i, stop);
      i = stop;
      continue;
    }
    const layer = /^@layer\s+[\w-]+\s*\{/.exec(css.slice(i, i + 80));
    if (layer) {
      closers.push(depth);
      i += layer[0].length;
      continue;
    }
    const ch = css[i];
    if (ch === "{") depth++;
    if (ch === "}") {
      if (closers.length && closers[closers.length - 1] === depth) {
        closers.pop();
        i++;
        continue;
      }
      depth--;
    }
    result += ch;
    i++;
  }
  return result;
}

async function buildJs() {
  const result = await esbuild.build({
    entryPoints: [path.join(pkg, "vendor", "entry.tsx")],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: ["es2020"],
    minify: true,
    legalComments: "eof",
    jsx: "automatic",
    alias: {
      "next/navigation": path.join(pkg, "vendor", "shims", "next-navigation.ts"),
      "next/link": path.join(pkg, "vendor", "shims", "next-link.tsx"),
    },
    define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
    logLevel: "silent",
  });
  return result.outputFiles[0].text;
}

async function themeScripts() {
  const result = await esbuild.build({
    entryPoints: [path.join(pkg, "src", "theme-script.tsx")],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    external: ["react", "react/jsx-runtime"],
    logLevel: "silent",
  });
  const tmp = path.join(pkg, "dist", `.theme-script-${process.pid}.mjs`);
  mkdirSync(path.dirname(tmp), { recursive: true });
  writeFileSync(tmp, result.outputFiles[0].text);
  try {
    const { createThemeScript } = await import(pathToFileURL(tmp).href);
    return { light: createThemeScript("light"), system: createThemeScript("system") };
  } finally {
    rmSync(tmp, { force: true });
  }
}

async function buildCss() {
  const read = (file) => readFileSync(file, "utf8");
  const fonts = ["opsz.css", "opsz-italic.css"]
    .map((file) => read(path.join(fontsource, file)))
    .join("\n")
    .replaceAll("./files/", "./fonts/");
  const css = [
    read(path.join(pkg, "vendor", "base.css")),
    unwrapLayers(read(path.join(pkg, "src", "tokens.css"))),
    unwrapLayers(read(path.join(pkg, "src", "chrome.css"))),
    fonts,
  ].join("\n");
  const result = await esbuild.transform(css, {
    loader: "css",
    minify: true,
    target: ["chrome100", "safari15", "firefox100"],
  });
  const files = [...new Set([...fonts.matchAll(/\.\/fonts\/([\w.-]+\.woff2)/g)].map((m) => m[1]))];
  return { css: result.code, files };
}

const readme = `# NEXORA chrome (vendored)

Built from @nexora/chrome by \`npm run vendor -w @nexora/chrome\` in the NEXORA repository
(ADR-0018). Copy this folder as a whole; do not edit it, rebuild instead.

In every page, with the folder served at /nexora-chrome/:

    <head>
      <script src="/nexora-chrome/nexora-theme.js"></script>   <!-- first in <head>, not deferred -->
      <link rel="stylesheet" href="/nexora-chrome/nexora-chrome.css">
      <script src="/nexora-chrome/nexora-chrome.js" defer></script>
    </head>
    <body>
      <nexora-bar product="Vigilo" product-href="/" open-label="Open Vigilo" open-href="/dashboard"
        sections='[{"label":"Pricing","href":"/pricing"},{"label":"Docs","href":"/docs"}]'></nexora-bar>
      <main id="main">...</main>
      <nexora-footer></nexora-footer>
    </body>

- Leave out nexora-theme.js while the page's own content has no dark styles: the chrome then stays
  light and shows no theme switch. With it, the bar and footer follow the visitor's Light, Dark or
  System choice, saved on .onenexora.com. Apps that follow the device by default use
  nexora-theme-system.js and theme-fallback="system" on both elements (ADR-0020).
- The skip link targets #main.
- CSP: script-src and style-src 'self' and font-src 'self' are enough.
`;

const [js, theme, { css, files }] = await Promise.all([buildJs(), themeScripts(), buildCss()]);
if (check) {
  console.log(
    `vendor: js ${(js.length / 1024).toFixed(0)} KB, css ${(css.length / 1024).toFixed(0)} KB, ${files.length} font files`,
  );
} else {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(path.join(out, "fonts"), { recursive: true });
  writeFileSync(path.join(out, "nexora-chrome.js"), js);
  writeFileSync(path.join(out, "nexora-chrome.css"), css);
  writeFileSync(path.join(out, "nexora-theme.js"), theme.light + "\n");
  writeFileSync(path.join(out, "nexora-theme-system.js"), theme.system + "\n");
  for (const file of files)
    copyFileSync(path.join(fontsource, "files", file), path.join(out, "fonts", file));
  copyFileSync(path.join(fontsource, "LICENSE"), path.join(out, "fonts", "LICENSE"));
  writeFileSync(path.join(out, "README.md"), readme);
  console.log(
    `vendor: wrote ${path.relative(process.cwd(), out)} (js ${(js.length / 1024).toFixed(0)} KB, css ${(css.length / 1024).toFixed(0)} KB, ${files.length} fonts)`,
  );
}
