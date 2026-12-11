#!/usr/bin/env node
/**
 * NEXORA contrast check.
 *
 * Reads src/tokens.css (the single source of the colour values),
 * converts every --nx-* HSL triplet to sRGB, and computes the WCAG 2.2
 * contrast ratio for every text-on-surface and UI-on-surface pair the design
 * language uses, in every surface scope (light, grey, dark, ink), plus the
 * translucent top bar over worst-case backdrops and the code panel's syntax
 * colours on ink.
 *
 * Usage (from packages/chrome):
 *   node scripts/contrast.mjs          writes contrast.json in the package root
 *   node scripts/contrast.mjs --check  only prints; exits 1 on any failure
 *                                      (`npm test -w packages/chrome`, and
 *                                      src/contrast.test.ts runs it in CI)
 *
 * Moved here from docs/design on the design/nexora-design-language branch.
 *
 * Thresholds (WCAG 2.2 AA): body text 4.5:1 (1.4.3), large text and
 * non-text UI such as control borders, focus indicators, chart marks 3:1
 * (1.4.11). Every pair in this file is held to the stricter value it needs;
 * no pair relies on the large-text exemption.
 *
 * No dependencies: runs on any Node >= 18.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const tokensPath = join(here, "../src/tokens.css");
const outPath = join(here, "../contrast.json");
const checkOnly = process.argv.includes("--check");

const TEXT = 4.5;
const UI = 3;

/* ------------------------------------------------------------------------ */
/* Parse tokens.css                                                          */
/* ------------------------------------------------------------------------ */
function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** Top-level rule blocks (selector -> declarations); skips @media blocks. */
function topLevelBlocks(css) {
  const blocks = [];
  let depth = 0;
  let start = 0;
  let selector = "";
  let inAt = false;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === "{") {
      if (depth === 0) {
        selector = css.slice(start, i).trim();
        inAt = selector.startsWith("@");
        start = i + 1;
      }
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        if (!inAt) blocks.push({ selector, body: css.slice(start, i) });
        start = i + 1;
      }
    }
  }
  return blocks;
}

function declarations(body) {
  const out = {};
  for (const m of body.matchAll(/(--nx-[\w-]+)\s*:\s*([^;]+);/g)) out[m[1].slice(5)] = m[2].trim();
  return out;
}

const css = stripComments(readFileSync(tokensPath, "utf8"));
const blocks = topLevelBlocks(css);
const SURFACES = ["light", "grey", "dark", "ink"];
const scopes = Object.fromEntries(SURFACES.map((s) => [s, {}]));
const globals = {};

for (const { selector, body } of blocks) {
  const decls = declarations(body);
  const sels = selector.split(",").map((s) => s.trim());
  for (const sel of sels) {
    const m = sel.match(/^\[data-nx-surface="(\w+)"\]$/);
    if (m && scopes[m[1]]) Object.assign(scopes[m[1]], decls);
    if (sel === ":root") Object.assign(globals, decls);
  }
}

/* ------------------------------------------------------------------------ */
/* Colour maths                                                              */
/* ------------------------------------------------------------------------ */
function parseTriplet(value, name) {
  const m = String(value).match(/^(-?[\d.]+)\s+([\d.]+)%\s+([\d.]+)%$/);
  if (!m) throw new Error(`--nx-${name} is not an HSL triplet: "${value}"`);
  return { h: +m[1], s: +m[2] / 100, l: +m[3] / 100 };
}

function hslToRgb({ h, s, l }) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r1, g1, b1] =
    hp < 1
      ? [c, x, 0]
      : hp < 2
        ? [x, c, 0]
        : hp < 3
          ? [0, c, x]
          : hp < 4
            ? [0, x, c]
            : hp < 5
              ? [x, 0, c]
              : [c, 0, x];
  const m = l - c / 2;
  // Browsers quantise to 8-bit sRGB; do the same so the ratio matches what renders.
  return [r1, g1, b1].map((v) => Math.round((v + m) * 255));
}

const hex = (rgb) => "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("");

function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Alpha composite in gamma-encoded sRGB, as browsers blend by default. */
function over(top, alpha, bottom) {
  return top.map((v, i) => Math.round(v * alpha + bottom[i] * (1 - alpha)));
}

function colour(scope, name) {
  const value = scopes[scope][name] ?? globals[name];
  if (value === undefined) throw new Error(`--nx-${name} missing in ${scope}`);
  return hslToRgb(parseTriplet(value, name));
}

/* ------------------------------------------------------------------------ */
/* The pairs the design language uses                                        */
/* ------------------------------------------------------------------------ */
const STATUS = ["success", "warning", "danger"];
const SEVERITY = ["sev-critical", "sev-high", "sev-medium", "sev-low", "sev-info"];
const CHARTS = ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5", "chart-6"];

/** [foreground, background, minimum, kind, use] */
function pairsFor() {
  const p = [];
  const many = (fg, bgs, min, kind, use) => bgs.forEach((bg) => p.push([fg, bg, min, kind, use]));

  many(
    "fg",
    [
      "bg",
      "bg-subtle",
      "bg-raised",
      "bg-hover",
      "bg-selected",
      "accent-tint",
      "fill-secondary",
      "fill-secondary-hover",
    ],
    TEXT,
    "text",
    "body text, headings, table cells, secondary button labels",
  );
  many(
    "fg-muted",
    ["bg", "bg-subtle", "bg-raised", "bg-hover", "bg-selected", "fill-secondary"],
    TEXT,
    "text",
    "secondary text, captions, placeholders, column headers",
  );
  many(
    "link",
    ["bg", "bg-subtle", "bg-raised", "bg-hover", "bg-selected", "accent-tint"],
    TEXT,
    "text",
    "links, selected nav item label, tertiary buttons",
  );
  many("link-hover", ["bg", "bg-subtle", "bg-raised", "bg-hover"], TEXT, "text", "hovered links");
  many("accent-fg", ["accent", "accent-hover"], TEXT, "text", "primary button label");
  many(
    "danger-fill-fg",
    ["danger-fill", "danger-fill-hover"],
    TEXT,
    "text",
    "destructive button label",
  );
  many("danger-on", ["danger"], TEXT, "text", "text on a --nx-danger fill (legacy bg-destructive)");
  for (const s of STATUS)
    many(
      s,
      ["bg", "bg-subtle", "bg-raised", "bg-hover", `${s}-tint`],
      TEXT,
      "text",
      `${s} text, icons and badges`,
    );
  for (const s of SEVERITY)
    many(
      s,
      ["bg", "bg-subtle", "bg-raised", "bg-hover", `${s}-tint`],
      TEXT,
      "text",
      `${s} label, icon and badge`,
    );
  /* Status and severity text inside a selected table row. */
  for (const s of [...STATUS, ...SEVERITY])
    many(s, ["bg-selected"], TEXT, "text", `${s} text in a selected row`);

  /* Controls also sit in hovered and selected rows (tables, menus, side nav). */
  many(
    "control-border",
    ["bg", "bg-subtle", "bg-raised", "bg-hover", "bg-selected"],
    UI,
    "ui",
    "input, select, checkbox and radio boundaries",
  );
  many(
    "focus",
    ["bg", "bg-subtle", "bg-raised", "bg-hover", "bg-selected", "accent-tint"],
    UI,
    "ui",
    "focus outline (2px, offset 2px; inset inside scroll containers)",
  );
  many(
    "accent",
    ["bg", "bg-subtle", "bg-raised", "bg-hover", "bg-selected"],
    UI,
    "ui",
    "checked checkbox, switch on, active tab and nav indicator, primary button edge",
  );
  many("danger", ["bg", "bg-subtle", "bg-raised"], UI, "ui", "invalid input border");
  many("danger-fill", ["bg", "bg-raised"], UI, "ui", "destructive button edge");
  for (const c of CHARTS)
    many(c, ["bg", "bg-subtle", "bg-raised"], UI, "ui", "chart line, bar and point marks");
  return p;
}

const results = {};
let checked = 0;
let failed = 0;
const failures = [];

for (const scope of SURFACES) {
  results[scope] = [];
  for (const [fg, bg, min, kind, use] of pairsFor()) {
    const a = colour(scope, fg);
    const b = colour(scope, bg);
    const r = ratio(a, b);
    const pass = r >= min;
    checked++;
    if (!pass) {
      failed++;
      failures.push(`${scope}: --nx-${fg} on --nx-${bg} = ${r.toFixed(2)} (needs ${min})`);
    }
    results[scope].push({
      fg: `--nx-${fg}`,
      bg: `--nx-${bg}`,
      fgHex: hex(a),
      bgHex: hex(b),
      ratio: +r.toFixed(2),
      min,
      kind,
      pass,
      use,
    });
  }
}

/* Top bar: translucent, over the worst backdrop that can scroll under it.
 * Light bar (default) and dark bar (data-nx-surface="dark" on the header,
 * used when the page opens on a dark hero). Text in the bar is --nx-fg only;
 * the Console button is an accent fill with its own label colour. */
const alpha = parseFloat(globals["topbar-alpha"]);
const backdrops = { "black (#000000)": [0, 0, 0], "white (#ffffff)": [255, 255, 255] };
for (const scope of ["light", "dark"]) backdrops[`${scope} --nx-bg`] = colour(scope, "bg");
results.topbar = [];
for (const bar of ["light", "dark"]) {
  for (const [label, under] of Object.entries(backdrops)) {
    const bgRgb = over(colour(bar, "topbar-bg"), alpha, under);
    const rows = [
      ["fg", TEXT, "text", "top bar links, wordmark, icons"],
      ["focus", UI, "ui", "focus outline inside the bar"],
    ];
    for (const [fg, min, kind, use] of rows) {
      const a = colour(bar, fg);
      const r = ratio(a, bgRgb);
      const pass = r >= min;
      checked++;
      if (!pass) {
        failed++;
        failures.push(`topbar ${bar} over ${label}: --nx-${fg} = ${r.toFixed(2)} (needs ${min})`);
      }
      results.topbar.push({
        bar,
        backdrop: label,
        alpha,
        fg: `--nx-${fg}`,
        fgHex: hex(a),
        bgHex: hex(bgRgb),
        ratio: +r.toFixed(2),
        min,
        kind,
        pass,
        use,
      });
    }
  }
}

/* Tooltip (same on every surface). */
{
  const a = colour("light", "tooltip-fg");
  const b = colour("light", "tooltip-bg");
  const r = ratio(a, b);
  checked++;
  const pass = r >= TEXT;
  if (!pass) {
    failed++;
    failures.push(`tooltip: ${r.toFixed(2)}`);
  }
  results.tooltip = [
    {
      fg: "--nx-tooltip-fg",
      bg: "--nx-tooltip-bg",
      fgHex: hex(a),
      bgHex: hex(b),
      ratio: +r.toFixed(2),
      min: TEXT,
      kind: "text",
      pass,
      use: "tooltip text",
    },
  ];
}

/* Code panels (marketing.css: .code-panel) are always ink, and their syntax colours are text,
 * so the two chart hues they borrow must reach 4.5:1 there, not only the 3:1 of a chart mark.
 * Plain code and flags are --nx-fg and --nx-fg-muted, already checked on ink above. */
results.code = [];
for (const [fg, use] of [
  ["chart-2", "code panel: commands (.tok-cmd)"],
  ["chart-6", "code panel: strings (.tok-str)"],
]) {
  const a = colour("ink", fg);
  const b = colour("ink", "bg");
  const r = ratio(a, b);
  const pass = r >= TEXT;
  checked++;
  if (!pass) {
    failed++;
    failures.push(`code on ink: --nx-${fg} on --nx-bg = ${r.toFixed(2)} (needs ${TEXT})`);
  }
  results.code.push({
    fg: `--nx-${fg}`,
    bg: "--nx-bg",
    fgHex: hex(a),
    bgHex: hex(b),
    ratio: +r.toFixed(2),
    min: TEXT,
    kind: "text",
    pass,
    use,
  });
}

/* Informational: values that are deliberately exempt or banned. */
const informational = [];
for (const scope of SURFACES) {
  const bg = colour(scope, "bg");
  for (const [name, why] of [
    ["hairline", "decorative dividers only; never the only boundary of a control"],
    ["fg-disabled", "disabled controls are exempt (WCAG 1.4.3); never used for content"],
  ]) {
    informational.push({
      scope,
      fg: `--nx-${name}`,
      bg: "--nx-bg",
      ratio: +ratio(colour(scope, name), bg).toFixed(2),
      note: why,
    });
  }
}
for (const [label, under] of Object.entries({ "black (#000000)": [0, 0, 0] })) {
  const bgRgb = over(colour("light", "topbar-bg"), alpha, under);
  for (const name of ["fg-muted", "link"]) {
    informational.push({
      scope: "topbar light",
      fg: `--nx-${name}`,
      bg: `bar over ${label}`,
      ratio: +ratio(colour("light", name), bgRgb).toFixed(2),
      note: "why muted text and accent-coloured text are banned inside the translucent bar",
    });
  }
}
for (const name of Object.keys(globals).filter((k) => k.startsWith("art-"))) {
  informational.push({
    scope: "light",
    fg: `--nx-${name}`,
    bg: "--nx-bg",
    ratio: +ratio(colour("light", name), colour("light", "bg")).toFixed(2),
    note: "decorative product art hue; never text, links, buttons or data marks",
  });
}

const report = {
  generatedBy: "packages/chrome/scripts/contrast.mjs",
  source: "packages/chrome/src/tokens.css",
  standard: "WCAG 2.2 AA: text 4.5:1 (1.4.3), non-text UI and graphics 3:1 (1.4.11)",
  summary: {
    pairsChecked: checked,
    passed: checked - failed,
    failed,
    allPass: failed === 0,
    lowestTextRatio: Math.min(
      ...Object.values(results)
        .flat()
        .filter((r) => r.kind === "text")
        .map((r) => r.ratio),
    ),
    lowestUiRatio: Math.min(
      ...Object.values(results)
        .flat()
        .filter((r) => r.kind === "ui")
        .map((r) => r.ratio),
    ),
  },
  failures,
  results,
  informational,
};

console.log(
  `Checked ${checked} pairs: ${checked - failed} pass, ${failed} fail. ` +
    `Lowest text ${report.summary.lowestTextRatio}:1, lowest UI ${report.summary.lowestUiRatio}:1.`,
);
for (const f of failures) console.log("FAIL " + f);
if (!checkOnly) writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n");
process.exit(failed ? 1 : 0);
