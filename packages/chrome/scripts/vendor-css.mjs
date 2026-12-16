/** CSS rewrites for the vendored chrome (scripts/vendor.mjs), kept apart so tests can import them. */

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

/** The elements every token is scoped to: the custom elements (display: contents still passes
 *  custom properties down), so the chrome's --nx-* never reach the product page, whose own
 *  tokens may share the prefix (Vigilo's --nx-bg is a hex colour, the chrome's an HSL triplet). */
const SCOPE = ":is(nexora-bar, nexora-footer)";

/** Splits a selector list on its top-level commas (not those inside `:is(...)`). */
function splitSelectors(prelude) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < prelude.length; i++) {
    const ch = prelude[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) {
      parts.push(prelude.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(prelude.slice(start).trim());
  return parts;
}

/** Rewrites the tokens' page-level selectors to SCOPE: `:root` becomes SCOPE and the dark theme
 *  on <html> (`[data-nx-theme="dark"]` alone) becomes `[data-nx-theme="dark"] SCOPE`. */
export function scopeTokens(css) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return bare.replace(/(^|[{};])(\s*)([^{}@;]+?)\s*\{/g, (match, before, space, prelude) => {
    const selectors = splitSelectors(prelude).map((selector) => {
      const trimmed = selector.trim();
      if (trimmed === ":root") return SCOPE;
      if (trimmed === '[data-nx-theme="dark"]') return `[data-nx-theme="dark"] ${SCOPE}`;
      return trimmed;
    });
    return `${before}${space}${selectors.join(",\n")} {`;
  });
}

const DARK = '[data-nx-theme="dark"]';
const LOCKED = `${SCOPE}[theme="dark"]`;

/** Adds the `theme="dark"` lock: every rule for the dark theme on <html> also applies inside an
 *  element that has theme="dark", so a dark-only product keeps the chrome dark whatever theme the
 *  visitor chose elsewhere. Run after scopeTokens. */
export function addDarkLock(css) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return bare.replace(/(^|[{};])(\s*)([^{}@;]+?)\s*\{/g, (match, before, space, prelude) => {
    const selectors = splitSelectors(prelude);
    const locked = selectors
      .filter((selector) => selector.startsWith(`${DARK} `))
      .map((selector) => {
        const rest = selector.slice(DARK.length + 1);
        return rest === SCOPE ? LOCKED : `${LOCKED} ${rest}`;
      });
    return `${before}${space}${[...selectors, ...locked].join(",\n")} {`;
  });
}

/** The chrome's class names that are not nx- prefixed and that a product's own CSS may also use
 *  (Prism and many others have their own .btn and .btn-primary). The vendored build renames them
 *  to nxc-* in both the CSS and the components, so neither side styles the other. */
const GENERIC =
  /(?<![\w-])(btn(?:-[a-z]+)?|badge(?:-[a-z]+)?|status-pill(?:__dot)?|skip-link|visually-hidden|spacer|tok-(?:cmd|flag|str)|code-panel(?:__[a-z]+)?|icon-tile|link-more|link-out|art)(?![\w-])/g;

/** Renames the generic classes in CSS: `.btn-primary` becomes `.nxc-btn-primary`. */
export function prefixCssClasses(css) {
  return css.replace(/\.(?=[a-z])([\w-]+)/g, (match, name) =>
    name.replace(GENERIC, "nxc-$1") === name ? match : `.${name.replace(GENERIC, "nxc-$1")}`,
  );
}

/** Renames the same classes in the components' string literals (never in a module path). */
export function prefixSourceClasses(source) {
  const rename = (text) => text.replace(GENERIC, "nxc-$1");
  return source
    .replace(/"([^"\\\n]*)"/g, (match, text) =>
      text.startsWith(".") ? match : `"${rename(text)}"`,
    )
    .replace(/`([^`]*)`/g, (match, text) => `\`${rename(text)}\``);
}
