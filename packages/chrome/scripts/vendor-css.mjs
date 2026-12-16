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

/** Rewrites the tokens' page-level selectors to SCOPE: `:root` becomes SCOPE and the dark theme
 *  on <html> (`[data-nx-theme="dark"]` alone) becomes `[data-nx-theme="dark"] SCOPE`. */
export function scopeTokens(css) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return bare.replace(/(^|[{};])(\s*)([^{}@;]+?)\s*\{/g, (match, before, space, prelude) => {
    const selectors = prelude.split(",").map((selector) => {
      const trimmed = selector.trim();
      if (trimmed === ":root") return SCOPE;
      if (trimmed === '[data-nx-theme="dark"]') return `[data-nx-theme="dark"] ${SCOPE}`;
      return trimmed;
    });
    return `${before}${space}${selectors.join(",\n")} {`;
  });
}
