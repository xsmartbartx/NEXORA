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
 * Then the same again for the dark theme (ADR-0019) as it renders: the page
 * and each scope with the values data-nx-theme="dark" gives it, read from the
 * selector lists in tokens.css (page and light take the dark set, grey takes
 * ink, dark and ink keep theirs), the bar over every backdrop that theme puts
 * under it, the tooltip, and the code panel's syntax colours.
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

/*
 * The dark theme: `[data-nx-theme="dark"]` (the page: <html>, and everything with no scope of its
 * own) and `[data-nx-theme="dark"] [data-nx-surface="…"]` join the selector list of a set. They
 * outrank the plain scope selectors (later in the file, or more specific), so in that theme a scope
 * is its own values overlaid with what those selectors give it. `borrowed` records which set's
 * colours each one takes, for the report.
 */
const THEMED = ["page", ...SURFACES];
const themed = {};
const borrowed = {};

for (const { selector, body } of blocks) {
  const decls = declarations(body);
  const sels = selector.split(",").map((s) => s.trim());
  const ownSurface = sels
    .map((sel) => sel.match(/^\[data-nx-surface="(\w+)"\]$/)?.[1])
    .find(Boolean);
  for (const sel of sels) {
    const m = sel.match(/^\[data-nx-surface="(\w+)"\]$/);
    if (m && scopes[m[1]]) Object.assign(scopes[m[1]], decls);
    if (sel === ":root") Object.assign(globals, decls);
    const t = sel.match(/^\[data-nx-theme="dark"\](?:\s+\[data-nx-surface="(\w+)"\])?$/);
    if (t) {
      const target = t[1] ?? "page";
      themed[target] = { ...themed[target], ...decls };
      if (ownSurface && decls.bg) borrowed[target] = ownSurface;
    }
  }
}
if (!themed.page?.bg) throw new Error('tokens.css: [data-nx-theme="dark"] declares no colours');

/** Each scope's values in the dark theme (the page starts from :root, the light values). */
const darkTheme = Object.fromEntries(
  THEMED.map((t) => [t, { ...(t === "page" ? globals : scopes[t]), ...themed[t] }]),
);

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

/** A token's sRGB value in a set of declarations, falling back to :root. */
function colourIn(decls, name, where) {
  const value = decls[name] ?? globals[name];
  if (value === undefined) throw new Error(`--nx-${name} missing in ${where}`);
  return hslToRgb(parseTriplet(value, name));
}

function colour(scope, name) {
  return colourIn(scopes[scope], name, scope);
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
  /* Segmented controls, the footer's theme switch among them: the checked option is a raised pill
   * whose outline is its 3:1 boundary against the track, and the focus ring crosses the track. */
  many(
    "control-border",
    ["fill-secondary"],
    UI,
    "ui",
    "segmented control and theme switch: the checked option's outline against the track",
  );
  many("focus", ["fill-secondary"], UI, "ui", "focus ring over a segmented control's track");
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
const lowest = { text: Infinity, ui: Infinity };

/** Checks one pair (`a` on `b`), counts it, and adds its row to `rows` after the `fields`. */
function check(rows, label, a, b, min, kind, use, fields) {
  const r = ratio(a, b);
  const pass = r >= min;
  checked++;
  lowest[kind] = Math.min(lowest[kind], +r.toFixed(2));
  if (!pass) {
    failed++;
    failures.push(`${label} = ${r.toFixed(2)} (needs ${min})`);
  }
  rows.push({
    ...fields,
    fgHex: hex(a),
    bgHex: hex(b),
    ratio: +r.toFixed(2),
    min,
    kind,
    pass,
    use,
  });
}

/** Every pair of the design language in one scope's values (`decls`); `extra` leads each row. */
function checkScope(rows, where, decls, extra = {}) {
  for (const [fg, bg, min, kind, use] of pairsFor()) {
    check(
      rows,
      `${where}: --nx-${fg} on --nx-${bg}`,
      colourIn(decls, fg, where),
      colourIn(decls, bg, where),
      min,
      kind,
      use,
      { ...extra, fg: `--nx-${fg}`, bg: `--nx-${bg}` },
    );
  }
}

for (const scope of SURFACES) {
  results[scope] = [];
  checkScope(results[scope], scope, scopes[scope]);
}

/* Top bar: translucent, over the worst backdrop that can scroll under it. Text in the bar is
 * --nx-fg only; the Console button is an accent fill with its own label colour. */
const alpha = parseFloat(globals["topbar-alpha"]);
const BAR_ROWS = [
  ["fg", TEXT, "text", "top bar links, wordmark, icons"],
  ["focus", UI, "ui", "focus outline inside the bar"],
];

/** The bar in each of `bars` (name -> its values) over each of `backdrops` (label -> sRGB). */
function checkBar(rows, where, bars, backdrops) {
  for (const [bar, decls] of Object.entries(bars)) {
    for (const [label, under] of Object.entries(backdrops)) {
      const bgRgb = over(colourIn(decls, "topbar-bg", bar), alpha, under);
      for (const [fg, min, kind, use] of BAR_ROWS) {
        check(
          rows,
          `${where} ${bar} over ${label}: --nx-${fg}`,
          colourIn(decls, fg, bar),
          bgRgb,
          min,
          kind,
          use,
          { bar, backdrop: label, alpha, fg: `--nx-${fg}` },
        );
      }
    }
  }
}

/* Light bar (default) and dark bar (data-nx-surface="dark" on the header, while a dark or ink
 * band is under it). */
const backdrops = { "black (#000000)": [0, 0, 0], "white (#ffffff)": [255, 255, 255] };
for (const scope of ["light", "dark"]) backdrops[`${scope} --nx-bg`] = colour(scope, "bg");
results.topbar = [];
checkBar(results.topbar, "topbar", { light: scopes.light, dark: scopes.dark }, backdrops);

/** The tooltip: the same on every surface. */
function checkTooltip(rows, where) {
  const tooltip = { fg: "--nx-tooltip-fg", bg: "--nx-tooltip-bg" };
  const a = colourIn(globals, "tooltip-fg", where);
  const b = colourIn(globals, "tooltip-bg", where);
  check(rows, `${where}`, a, b, TEXT, "text", "tooltip text", tooltip);
}

results.tooltip = [];
checkTooltip(results.tooltip, "tooltip");

/* Code panels (marketing.css: .code-panel) are always ink, and their syntax colours are text,
 * so the two chart hues they borrow must reach 4.5:1 there, not only the 3:1 of a chart mark.
 * Plain code and flags are --nx-fg and --nx-fg-muted, already checked on ink above. */
const SYNTAX = [
  ["chart-2", "code panel: commands (.tok-cmd)"],
  ["chart-6", "code panel: strings (.tok-str)"],
];

function checkCode(rows, where, ink) {
  for (const [fg, use] of SYNTAX) {
    check(
      rows,
      `${where}: --nx-${fg} on --nx-bg`,
      colourIn(ink, fg, where),
      colourIn(ink, "bg", where),
      TEXT,
      "text",
      use,
      { fg: `--nx-${fg}`, bg: "--nx-bg" },
    );
  }
}

results.code = [];
checkCode(results.code, "code on ink", scopes.ink);

/* The dark theme (data-nx-theme="dark" on <html>), as it renders. Every pair in the page (no
 * scope: body text, the docs, the bar when no band is under it) and in each scope with its themed
 * values. The bar is always dark here: it inherits the page's values, or carries
 * data-nx-surface="dark" over a dark or ink band, over any backdrop that theme can put under it.
 * Then the tooltip and the code panel, which stays ink.
 *
 * The remap only borrows the dark and ink sets, so nearly every one of these pairs is a colour pair
 * already listed above. Each is still checked and counted (a failure is named in `failures` like
 * any other), but `themeDark` lists, per section, only the rows whose colours and threshold no
 * earlier row lists, with the section's count and lowest ratios. Each scope also names the set it
 * borrows (`set`) and, in `samePairsAs`, the light-theme results it matches pair for pair: null when
 * any pair differs (a value the remap missed, or a new one), and such a pair is then a listed row. */
const pairKey = (row) => `${row.fgHex} on ${row.bgHex} >= ${row.min}`;
const listed = new Set(Object.values(results).flat().map(pairKey));
const themeDark = {};

/** A dark-theme section as the report keeps it: its counts and only the rows not listed before. */
function darkSection(rows, extra = {}) {
  const fresh = [];
  for (const row of rows) {
    if (listed.has(pairKey(row))) continue;
    listed.add(pairKey(row));
    fresh.push(row);
  }
  const min = (kind) => {
    const ratios = rows.filter((row) => row.kind === kind).map((row) => row.ratio);
    return ratios.length ? Math.min(...ratios) : null;
  };
  return {
    ...extra,
    pairsChecked: rows.length,
    passed: rows.filter((row) => row.pass).length,
    lowestTextRatio: min("text"),
    lowestUiRatio: min("ui"),
    rows: fresh,
  };
}

for (const target of THEMED) {
  const rows = [];
  const set = borrowed[target] ?? target;
  checkScope(rows, `dark theme ${target}`, darkTheme[target], { scope: target });
  const same = rows.every(
    (row, i) => row.fgHex === results[set][i]?.fgHex && row.bgHex === results[set][i]?.bgHex,
  );
  themeDark[target] = darkSection(rows, { set, samePairsAs: same ? `results.${set}` : null });
}

const darkBackdrops = { "black (#000000)": [0, 0, 0], "white (#ffffff)": [255, 255, 255] };
for (const target of THEMED) {
  darkBackdrops[`${target} --nx-bg`] = colourIn(darkTheme[target], "bg", target);
}
const darkBar = [];
checkBar(
  darkBar,
  "dark theme topbar",
  { page: darkTheme.page, dark: darkTheme.dark },
  darkBackdrops,
);
themeDark.topbar = darkSection(darkBar);

const darkTooltip = [];
checkTooltip(darkTooltip, "dark theme tooltip");
themeDark.tooltip = darkSection(darkTooltip);

const darkCode = [];
checkCode(darkCode, "dark theme code on ink", darkTheme.ink);
themeDark.code = darkSection(darkCode);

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
/* Dark theme: band edges. A grey band (now ink) meets the page (now dark) with only a small step
 * of tone, and a dark band next to a light one, or ink next to grey, with none: those pairs, and
 * the footer, get a hairline (marketing.css, chrome.css), decorative like every hairline. */
informational.push({
  scope: "theme-dark",
  fg: "grey band --nx-bg",
  bg: "page --nx-bg",
  ratio: +ratio(
    colourIn(darkTheme.grey, "bg", "grey"),
    colourIn(darkTheme.page, "bg", "page"),
  ).toFixed(2),
  note: "the step between an ink-coloured band or the footer and the dark page: an edge, but a faint one",
});
for (const target of ["page", "grey"]) {
  informational.push({
    scope: `theme-dark ${target}`,
    fg: "--nx-hairline",
    bg: "--nx-bg",
    ratio: +ratio(
      colourIn(darkTheme[target], "hairline", target),
      colourIn(darkTheme[target], "bg", target),
    ).toFixed(2),
    note: "the hairline between two bands that share a colour in the dark theme, and above the footer",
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
    lowestTextRatio: lowest.text,
    lowestUiRatio: lowest.ui,
  },
  failures,
  results,
  themeDark,
  informational,
};

console.log(
  `Checked ${checked} pairs: ${checked - failed} pass, ${failed} fail. ` +
    `Lowest text ${report.summary.lowestTextRatio}:1, lowest UI ${report.summary.lowestUiRatio}:1.`,
);
for (const f of failures) console.log("FAIL " + f);
if (!checkOnly) writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n");
process.exit(failed ? 1 : 0);
